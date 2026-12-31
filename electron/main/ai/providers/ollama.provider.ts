import type { AIModelOption } from '@shared/types'
import { logger } from '../../infra/logger.service'
import { recordUsage } from '../../infra/usage-tracker.service'
import { aiConfigService } from '../config/ai-config.service'
import type { AIChatMessage, AIChatResult, AIGenerateOptions, AIProvider, ProviderHealth } from '../types'

/** Keep the model loaded between requests to avoid cold-start latency. */
const KEEP_ALIVE = '30m'

/** Smaller context window speeds up prompt evaluation on local hardware. */
const DEFAULT_NUM_CTX = 4096
const MAX_NUM_CTX = 16_384
const CHARS_PER_TOKEN = 3.5

/** Ollama silently drops the start of a prompt that doesn't fit, so make room for it and the answer. */
export function contextSize(promptChars: number, answerTokens = 1024): number {
  const needed = Math.ceil((promptChars / CHARS_PER_TOKEN + answerTokens) / 1024) * 1024
  return Math.min(MAX_NUM_CTX, Math.max(DEFAULT_NUM_CTX, needed))
}

interface OllamaTag {
  name: string
  size?: number
  details?: { parameter_size?: string; quantization_level?: string }
}

interface OllamaChatResponse {
  message?: { role: string; content: string }
  done?: boolean
  prompt_eval_count?: number
  eval_count?: number
  eval_duration?: number
}

/**
 * Ollama (local) provider. Talks to the Ollama REST API (default
 * http://localhost:11434) so lightweight tasks run on-device without spending
 * OpenAI tokens. Supports streaming via newline-delimited JSON.
 */
export class OllamaProvider implements AIProvider {
  readonly id = 'ollama' as const
  readonly label = 'Ollama (Local)'

  private baseUrl(): string {
    return aiConfigService.getOllamaBaseUrl()
  }

  private resolveModel(options: AIGenerateOptions): string {
    return options.model || aiConfigService.get().ollama.model || 'llama3.2'
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl())
  }

  /** Preload a model into memory so the first chat token arrives faster. */
  async warmup(model?: string): Promise<void> {
    const resolved = model || this.resolveModel({})
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 120_000)
    try {
      await fetch(`${this.baseUrl()}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: resolved,
          messages: [{ role: 'user', content: 'ping' }],
          stream: false,
          keep_alive: KEEP_ALIVE,
          options: { num_predict: 1, num_ctx: DEFAULT_NUM_CTX }
        }),
        signal: controller.signal
      })
    } catch {
      // Best-effort — Ollama may be offline or the model may not be installed yet.
    } finally {
      clearTimeout(timeout)
    }
  }

  async chat(messages: AIChatMessage[], options: AIGenerateOptions): Promise<AIChatResult> {
    const model = this.resolveModel(options)
    const res = await fetch(`${this.baseUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        keep_alive: KEEP_ALIVE,
        ...(options.json ? { format: 'json' } : {}),
        options: this.buildOptions(options, messages)
      }),
      signal: options.signal
    })
    if (!res.ok) {
      throw new Error(`Ollama request failed (${res.status}). Is the model "${model}" installed?`)
    }
    const data = (await res.json()) as OllamaChatResponse
    const promptTokens = data.prompt_eval_count ?? 0
    const completionTokens = data.eval_count ?? 0
    const tokensPerSec =
      data.eval_count && data.eval_duration ? data.eval_count / (data.eval_duration / 1e9) : undefined

    recordUsage({
      feature: options.meta?.feature ?? 'chat',
      projectId: options.meta?.projectId,
      model,
      local: true,
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens
      }
    })

    return {
      text: data.message?.content ?? '',
      model,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      tokensPerSec
    }
  }

  async listModels(): Promise<AIModelOption[]> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)
    try {
      const res = await fetch(`${this.baseUrl()}/api/tags`, { signal: controller.signal })
      if (!res.ok) return []
      const data = (await res.json()) as { models?: OllamaTag[] }
      return (data.models ?? []).map((m) => ({
        id: m.name,
        label: m.name,
        description: m.details?.parameter_size
          ? `${m.details.parameter_size}${m.details.quantization_level ? ` · ${m.details.quantization_level}` : ''}`
          : undefined,
        sizeBytes: m.size,
        provider: 'ollama' as const
      }))
    } catch {
      return []
    } finally {
      clearTimeout(timeout)
    }
  }

  async healthCheck(): Promise<ProviderHealth> {
    const started = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)
    try {
      const res = await fetch(`${this.baseUrl()}/api/version`, { signal: controller.signal })
      if (!res.ok) {
        return { ok: false, detail: `Ollama responded ${res.status}`, responseMs: Date.now() - started }
      }
      const version = ((await res.json()) as { version?: string }).version
      const models = await this.listModels()
      return {
        ok: true,
        detail: models.length ? `${models.length} model${models.length === 1 ? '' : 's'}` : 'Running (no models)',
        version,
        models,
        responseMs: Date.now() - started
      }
    } catch {
      return {
        ok: false,
        detail: `Cannot reach Ollama at ${this.baseUrl()}`,
        responseMs: Date.now() - started
      }
    } finally {
      clearTimeout(timeout)
    }
  }

  private buildOptions(options: AIGenerateOptions, messages: AIChatMessage[]): Record<string, unknown> {
    const opts: Record<string, unknown> = { num_batch: 512 }
    if (typeof options.temperature === 'number') opts.temperature = options.temperature
    if (typeof options.maxTokens === 'number') {
      // Cap chat output length on local models — long generations block the UI.
      const cap = options.requestType === 'CHAT' ? 2048 : options.maxTokens
      opts.num_predict = Math.min(options.maxTokens, cap)
    }
    opts.num_ctx = contextSize(
      messages.reduce((sum, m) => sum + m.content.length, 0),
      opts.num_predict as number | undefined
    )
    return opts
  }
}

export const ollamaProvider = new OllamaProvider()
