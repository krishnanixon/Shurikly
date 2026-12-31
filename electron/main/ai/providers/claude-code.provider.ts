/**
 * Claude Code as an AI provider: runs the locally installed `claude` CLI in print mode, using the
 * user's own Claude login. It is used as a text model only — no tools, MCP servers, settings or
 * project files — so it can't read `.env` files or run anything, and it gets a minimal environment.
 */
import { spawn } from 'child_process'
import { existsSync, mkdtempSync } from 'fs'
import { homedir, tmpdir } from 'os'
import { delimiter, join } from 'path'
import type { AIModelOption } from '@shared/types'
import { recordUsage } from '../../infra/usage-tracker.service'
import type { AIChatMessage, AIChatResult, AIGenerateOptions, AIProvider, ProviderHealth } from '../types'

const TIMEOUT_MS = 180_000
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024
/** Everything else in the app's environment (API keys, tokens) stays out of the child process. */
const PASSED_ENV =
  /^(HOME|USER|LOGNAME|PATH|LANG|LC_ALL|TMPDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|SystemRoot|ComSpec|PATHEXT|CLAUDE_CONFIG_DIR|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS)$/i

export const CLAUDE_CODE_DEFAULT_MODEL = 'default'

export const CLAUDE_CODE_MODELS: AIModelOption[] = [
  { id: CLAUDE_CODE_DEFAULT_MODEL, label: 'Claude Code default', provider: 'claude-code' },
  { id: 'opus', label: 'Opus', provider: 'claude-code' },
  { id: 'sonnet', label: 'Sonnet', provider: 'claude-code' },
  { id: 'haiku', label: 'Haiku', provider: 'claude-code' }
]

export function claudeEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(source).filter(([key]) => PASSED_ENV.test(key)))
}

export function claudeArgs(system: string, model?: string): string[] {
  return [
    '-p',
    '--output-format', 'json',
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--system-prompt', system,
    ...(model && model !== CLAUDE_CODE_DEFAULT_MODEL ? ['--model', model] : [])
  ]
}

/** Apps opened from the Dock or Start menu don't inherit the shell's PATH, so look in the usual places too. */
function findClaude(name = process.platform === 'win32' ? 'claude.exe' : 'claude'): string | null {
  const dirs = [
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    ...(process.env.PATH ?? '').split(delimiter)
  ]
  return dirs.filter(Boolean).map((dir) => join(dir, name)).find((file) => existsSync(file)) ?? null
}

function notFound(): string {
  // An npm install on Windows is a script, which can't be started without a shell.
  return process.platform === 'win32' && findClaude('claude.cmd')
    ? 'Claude Code was installed with npm, which Shurikly cannot start on Windows. Run `claude install` to get the native version.'
    : 'Claude Code is not installed. Install it, then run `claude` once to sign in.'
}

let workDir: string | null = null

function run(args: string[], input: string, signal?: AbortSignal, timeoutMs = TIMEOUT_MS): Promise<string> {
  const binary = findClaude()
  if (!binary) return Promise.reject(new Error(notFound()))
  if (!workDir || !existsSync(workDir)) workDir = mkdtempSync(join(tmpdir(), 'shurikly-ai-'))
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd: workDir!, env: claudeEnv(), signal, timeout: timeoutMs, windowsHide: true })
    let out = ''
    let err = ''
    // Decodes characters that are split across chunks.
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      out += chunk
      if (out.length > MAX_OUTPUT_BYTES) child.kill()
    })
    child.stderr.on('data', (chunk: string) => {
      err = (err + chunk).slice(-2000)
    })
    child.on('error', reject)
    child.on('close', (code, killedBy) => {
      // A failed request still prints its JSON result, which explains the failure better than stderr.
      if (code === 0 || out.trim().startsWith('{')) resolve(out)
      else reject(new Error(err.trim() || (killedBy ? 'Claude Code took too long and was stopped.' : `Claude Code exited with code ${code}`)))
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

/** The CLI takes one prompt, so earlier turns are sent as a labelled transcript. */
export function toPrompt(messages: AIChatMessage[]): { system: string; prompt: string } {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const turns = messages.filter((m) => m.role !== 'system')
  const prompt =
    turns.length === 1
      ? turns[0].content
      : `Conversation so far:\n\n${turns.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n')}\n\nReply to the last user message.`
  return { system: system || 'You are a helpful API development assistant.', prompt }
}

class ClaudeCodeProvider implements AIProvider {
  readonly id = 'claude-code' as const
  readonly label = 'Claude Code'

  isConfigured(): boolean {
    return findClaude() !== null
  }

  async chat(messages: AIChatMessage[], options: AIGenerateOptions): Promise<AIChatResult> {
    const { system, prompt } = toPrompt(messages)
    const json = options.json ? '\n\nRespond with JSON only, without markdown fences.' : ''
    const raw = await run(claudeArgs(system + json, options.model), prompt, options.signal)
    let reply: { is_error?: boolean; result?: string; usage?: Record<string, number>; modelUsage?: Record<string, unknown> }
    try {
      reply = JSON.parse(raw)
    } catch {
      throw new Error('Claude Code returned an unreadable response. Update it with `claude update`.')
    }
    if (reply.is_error || typeof reply.result !== 'string') {
      throw new Error(reply.result || 'Claude Code could not complete the request. Run `claude` once to check you are signed in.')
    }
    const usage = reply.usage ?? {}
    const promptTokens = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)
    const completionTokens = usage.output_tokens ?? 0
    const model = Object.keys(reply.modelUsage ?? {})[0] ?? options.model ?? CLAUDE_CODE_DEFAULT_MODEL
    recordUsage({
      feature: options.meta?.feature ?? 'chat',
      projectId: options.meta?.projectId,
      model,
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens }
    })
    const fenced = options.json ? reply.result.trim().match(/^```(?:json)?\s*([\s\S]*?)```$/) : null
    return { text: fenced ? fenced[1].trim() : reply.result, model, promptTokens, completionTokens, totalTokens: promptTokens + completionTokens }
  }

  async listModels(): Promise<AIModelOption[]> {
    return CLAUDE_CODE_MODELS
  }

  async healthCheck(): Promise<ProviderHealth> {
    const started = Date.now()
    try {
      const version = (await run(['--version'], '', undefined, 10_000)).trim()
      return { ok: true, detail: `Installed (${version})`, version, models: CLAUDE_CODE_MODELS, responseMs: Date.now() - started }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : 'Not available', responseMs: Date.now() - started }
    }
  }
}

export const claudeCodeProvider = new ClaudeCodeProvider()
