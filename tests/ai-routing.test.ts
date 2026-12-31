import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AIProviderConfig } from '@shared/types/ai'
import type { ApiSpec } from '@shared/types/ai-engineer'
import type { AIChatMessage, AIGenerateOptions } from '../electron/main/ai/types'

const env = vi.hoisted(() => ({
  config: {} as AIProviderConfig,
  variables: [] as { key: string; value: string; secret?: boolean }[],
  calls: [] as { id: string; messages: { role: string; content: string }[]; type?: string }[],
  reply: async (_id: string, _options: unknown): Promise<{ text: string; model: string }> => ({ text: 'ok', model: 'm' }),
  usage: [] as object[]
}))
vi.mock('electron', () => ({ app: { getPath: () => '' } }))
vi.mock('../electron/main/infra/logger.service', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('../electron/main/infra/workspace-store', () => ({
  workspaceStore: { load: () => ({ payload: JSON.stringify({ variables: env.variables }) }) }
}))
vi.mock('../electron/main/ai/config/ai-config.service', () => ({ aiConfigService: { get: () => env.config } }))
vi.mock('../electron/main/ai/providers/registry', () => ({
  getProvider: (id: string) => ({
    label: id,
    isConfigured: () => true,
    chat: (messages: AIChatMessage[], options: AIGenerateOptions) => {
      env.calls.push({ id, messages, type: options.requestType })
      return env.reply(id, options)
    }
  })
}))
vi.mock('../electron/main/infra/json-store', () => ({ readJsonFile: () => env.usage, writeJsonFile: vi.fn() }))
vi.mock('../electron/main/ai', async () => ({
  aiRouter: (await import('../electron/main/ai/router/router')).aiRouter,
  aiManager: { getStatus: async () => ({ config: env.config, providers: [{ id: 'openai', configured: true, online: true }, { id: 'ollama', configured: true, online: false }] }) }
}))

const { assistantReply, cancelAssistantReply } = await import('../electron/main/ai/assistant')
const { contextSize } = await import('../electron/main/ai/providers/ollama.provider')
const { aiEngineerProvider } = await import('../electron/main/ai-engineer/ai-engineer-provider')

beforeEach(() => {
  env.calls.length = 0
  env.variables = []
  env.reply = async () => ({ text: 'ok', model: 'm' })
  env.config = {
    mode: 'hybrid', cloudProvider: 'openai', openai: { model: 'gpt', temperature: 0, maxTokens: 4096 }, ollama: { baseUrl: '', model: 'l' },
    fallbackEnabled: true, creditGuardEnabled: false, dailyTokenBudget: 0, allowPaidFallback: true
  } as AIProviderConfig
})

const ask = (content: string, reference?: string) => assistantReply([{ role: 'user', content }], reference)

describe('assistant questions', () => {
  it('stay local in hybrid mode when short, and go to the cloud when long', async () => {
    await ask('hello')
    await ask('hello', 'x'.repeat(9000))
    expect(env.calls.map((c) => c.id)).toEqual(['ollama', 'openai'])
  })

  it('do not start a second provider after Stop', async () => {
    env.reply = (_id, options) =>
      new Promise((_resolve, reject) => {
        ;(options as AIGenerateOptions).signal!.addEventListener('abort', () => reject(new Error('aborted')))
      })
    const reply = ask('hello')
    const stopped = expect(reply).rejects.toThrow('aborted')
    await vi.waitFor(() => expect(env.calls).toHaveLength(1))
    cancelAssistantReply()
    await stopped
    expect(env.calls).toHaveLength(1)
  })

  it('keep the question and say so when the reference is shortened for a local model', async () => {
    env.config.mode = 'ollama'
    const reply = await ask('What is the limit?', 'ref '.repeat(12_000))
    expect(reply.shortened).toBe(true)
    const { content } = env.calls[0].messages.at(-1)!
    expect(content.length).toBeLessThan(15_000)
    expect(content.endsWith('What is the limit?')).toBe(true)
  })
})

describe('AI test generation', () => {
  const spec = { baseUrl: 'https://a.test', endpoints: Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, method: 'GET', path: `/${i}`, parameters: [], responses: [], tags: [] })) } as unknown as ApiSpec
  const one = JSON.stringify({ tests: [{ name: 't', method: 'GET', url: 'https://a.test/0', expectedStatus: [200], reason: 'r', riskLevel: 'low', category: 'functional' }] })

  it('asks in batches and keeps what it has when a call fails', async () => {
    env.config.fallbackEnabled = false
    let n = 0
    env.reply = async () => {
      if (++n === 3) throw new Error('429 slow down')
      return { text: one, model: 'm' }
    }
    const result = await aiEngineerProvider.generateTests(spec, 100)
    expect(env.calls.map((c) => c.id)).toEqual(['openai', 'openai', 'openai'])
    expect(result.tests).toHaveLength(2)
    expect(result.warning).toBe('429 slow down')
  })

  it('reports answers that were cut off', async () => {
    env.reply = async () => ({ text: '{"tests":[{"name":', model: 'm' })
    expect((await aiEngineerProvider.generateTests(spec, 100)).warning).toContain('could not be read')
  })
})

it('sizes the local model’s context to the prompt', () => {
  expect(contextSize(100)).toBe(4096)
  expect(contextSize(14_000, 4096)).toBeGreaterThanOrEqual(8096)
  expect(contextSize(1_000_000)).toBe(16_384)
})

it('counts only cloud tokens from today against the budget', async () => {
  const today = new Date().toISOString()
  env.usage = [{ totalTokens: 5, createdAt: today }, { totalTokens: 7, createdAt: today, local: true }, { totalTokens: 9, createdAt: '2020-01-01T00:00:00Z' }]
  const { usageRepository } = await import('../electron/main/repositories/usage.repository')
  expect(await usageRepository.getTodayCloudTokens()).toBe(5)
})
