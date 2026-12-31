import { aiRouter } from '../ai'
import { aiManager } from '../ai'
import { logger } from '../infra/logger.service'
import {
  aiFailureAnalysisResponseSchema,
  aiTestGenerationResponseSchema,
  type ParsedAiGeneratedTest
} from '@shared/lib/ai-engineer/schemas'
import { redactBodyContent } from '@shared/lib/redact-secrets'
import type { ApiSpec } from '@shared/types/ai-engineer'

function stripMarkdownJson(text: string): string {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  return fence ? fence[1].trim() : text.trim()
}

function parseReply<T>(schema: { parse: (v: unknown) => T }, raw: string): T {
  return schema.parse(JSON.parse(stripMarkdownJson(raw)))
}

/** Endpoints per call, so that the answer fits in its token limit. */
const ENDPOINTS_PER_CALL = 8
const MAX_ENDPOINTS = 40
const MAX_TESTS_PER_CALL = 16

export class AIEngineerProvider {
  async isOnline(): Promise<boolean> {
    try {
      const st = await aiManager.getStatus()
      // In hybrid mode this work goes to another provider than a chat question does.
      const { providerId } = aiRouter.resolveActive(st.config, 'API_GENERATION')
      const active = st.providers.find((p) => p.id === providerId)
      return Boolean(active?.configured && active.online)
    } catch {
      return false
    }
  }

  async enrichAnalysis(spec: ApiSpec): Promise<string | undefined> {
    const online = await this.isOnline()
    if (!online) return undefined
    const result = await aiRouter.chat(
      [
        {
          role: 'system',
          content:
            'You summarize REST APIs for engineers. Output markdown only. Do not invent endpoints. Mention auth patterns and notable validation gaps based on the spec provided.'
        },
        {
          role: 'user',
          content: `API specification (sanitized JSON):\n${JSON.stringify(spec, null, 2).slice(0, 120_000)}`
        }
      ],
      {
        temperature: 0.3,
        maxTokens: 1200,
        requestType: 'API_GENERATION',
        meta: { feature: 'ai-engineer-analyze' }
      }
    )
    return result.text.trim()
  }

  /** What could be generated, with the reason when something is missing. */
  async generateTests(spec: ApiSpec, maxTests: number): Promise<{ tests: ParsedAiGeneratedTest[]; warning?: string }> {
    if (!(await this.isOnline())) return { tests: [], warning: 'The AI provider is offline.' }
    const endpoints = spec.endpoints.slice(0, MAX_ENDPOINTS)
    const tests: ParsedAiGeneratedTest[] = []
    let unreadable = 0
    for (let i = 0; i < endpoints.length && tests.length < maxTests; i += ENDPOINTS_PER_CALL) {
      const limit = Math.min(MAX_TESTS_PER_CALL, maxTests - tests.length)
      try {
        const text = await this.requestTests(spec.baseUrl, endpoints.slice(i, i + ENDPOINTS_PER_CALL), limit)
        try {
          tests.push(...parseReply(aiTestGenerationResponseSchema, text).tests.slice(0, limit))
        } catch {
          unreadable++
        }
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'The AI request failed'
        logger.error(reason, 'AIEngineer')
        return { tests, warning: reason }
      }
    }
    if (unreadable) return { tests, warning: 'Some AI answers could not be read, so tests are missing.' }
    if (spec.endpoints.length > MAX_ENDPOINTS) return { tests, warning: `AI tests cover the first ${MAX_ENDPOINTS} endpoints.` }
    return { tests }
  }

  private async requestTests(baseUrl: string, endpoints: ApiSpec['endpoints'], maxTests: number): Promise<string> {
    const result = await aiRouter.chat(
      [
        {
          role: 'system',
          content: `You generate API test cases. Return JSON ONLY matching:
{"tests":[{"name","method","url","headers":{},"query":{},"body?","bodyType":"none|json|text","expectedStatus":[number],"assertions":[],"reason","riskLevel":"low|medium|high","category":"functional|edge|auth|regression","endpointId?"}]}
Rules:
- Start every URL with the given baseUrl
- Prefer low risk GET/HEAD tests; mark mutations medium/high risk
- Include auth tests (missing/invalid token) when securityRequired
- Include edge cases (missing fields, invalid types) for POST/PUT/PATCH
- Max ${maxTests} tests total
- Never include real secrets; use {{token}} placeholders
- Do not wrap in markdown`
        },
        { role: 'user', content: JSON.stringify({ baseUrl, endpoints }, null, 2).slice(0, 100_000) }
      ],
      {
        temperature: 0.25,
        maxTokens: 4096,
        json: true,
        requestType: 'API_GENERATION',
        meta: { feature: 'ai-engineer-generate-tests' }
      }
    )
    return result.text
  }

  async analyzeFailure(payload: {
    testName: string
    method: string
    url: string
    expectedStatus: number[]
    responseStatus: number
    responseBody: string
    assertionMessages: string[]
  }): Promise<ReturnType<typeof aiFailureAnalysisResponseSchema.parse> | null> {
    const online = await this.isOnline()
    if (!online) return null

    const result = await aiRouter.chat(
      [
        {
          role: 'system',
          content: `You analyze failed API tests for developers. Return JSON ONLY:
{"title","observedBehavior","expectedBehavior","likelyExplanation","category","suggestedNextStep"}
Rules:
- Separate observed vs expected vs speculation
- Do not claim confirmed vulnerabilities; use "appears to" / "potential issue"
- Do not invent server code or stack traces
- Base conclusions only on evidence provided`
        },
        {
          role: 'user',
          content: JSON.stringify(
            { ...payload, responseBody: redactBodyContent(payload.responseBody) },
            null,
            2
          ).slice(0, 8000)
        }
      ],
      {
        temperature: 0.2,
        maxTokens: 1024,
        json: true,
        requestType: 'API_GENERATION',
        meta: { feature: 'ai-engineer-failure-analysis' }
      }
    )

    try {
      return parseReply(aiFailureAnalysisResponseSchema, result.text)
    } catch {
      return null
    }
  }
}

export const aiEngineerProvider = new AIEngineerProvider()
