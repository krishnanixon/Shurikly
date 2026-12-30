import { v4 as uuidv4 } from 'uuid'
import { AUTH_SECRET_FIELDS, REDACTED, redactRequest } from '@shared/lib/redact-secrets'
import { createEmptyKeyValue, syncPathParams } from './requestBuilder'
import type { ApiRequest, GeneratedApiRequestResult, KeyValuePair, RequestAuth } from '../types/api.types'

/** Longer bodies are cut before they are sent to the model (`compactRequest` in api-studio-ai.service.ts). */
const MAX_BODY_SEEN = 4000

export interface ApplyGeneratedOptions {
  /** The request being edited. Leave out when the result becomes a new request. */
  current?: ApiRequest
  /** Variables that exist, so `{{name}}` is a real value and not an invented one. */
  knownVariables?: string[]
  /** The user described the change, so credentials in the reply can come from them. */
  fromPrompt?: boolean
}

/** True for what models write when they were not shown a value: `YOUR_TOKEN`, `[REDACTED]`, `<token>`, … */
export function isPlaceholder(value: string, knownVariables: string[] = []): boolean {
  const text = value.trim().replace(/^(?:bearer|basic|token|digest)\s+/i, '')
  const variable = /^\{\{\s*([\w.-]+)\s*\}\}$/.exec(text)
  if (variable) return !knownVariables.includes(variable[1])
  return !text || text.includes(REDACTED) || /^(?:your|example|sample|insert|replace)[\s_-]|^<.*>$|^[*x.•]+$/i.test(text)
}

function toPairs(entries: { key: string; value: string }[], kept: KeyValuePair[] = []): KeyValuePair[] {
  const pairs = entries
    .filter((e) => e.key.trim())
    .map((e) => ({ id: uuidv4(), key: e.key, value: e.value, enabled: true }))
  return [...pairs, ...kept, createEmptyKeyValue()]
}

/**
 * The model is shown neither secret values nor disabled rows. Put back secrets it replaced with
 * a placeholder, and keep the rows it could not know about.
 */
function mergePairs(
  reply: { key: string; value: string }[],
  current: KeyValuePair[],
  safe: KeyValuePair[],
  known: string[]
): KeyValuePair[] {
  const sameKey = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const hidden = current.filter((pair, i) => pair.enabled && pair.key.trim() && safe[i].value !== pair.value)
  const entries = reply.map((entry) => {
    const original = hidden.find((pair) => sameKey(pair.key, entry.key))
    return original && isPlaceholder(entry.value, known) ? { ...entry, value: original.value } : entry
  })
  const unseen = current.filter(
    (pair) =>
      pair.key.trim() && (!pair.enabled || (hidden.includes(pair) && !reply.some((entry) => sameKey(entry.key, pair.key))))
  )
  return toPairs(entries, unseen)
}

function mergeAuth(reply: RequestAuth, current: RequestAuth, options: ApplyGeneratedOptions): RequestAuth {
  if (current.type === 'none') return reply
  const sameType = reply.type === current.type
  const usable = Object.entries(reply).filter(([key, value]) => {
    if (key === 'type' || typeof value !== 'string' || isPlaceholder(value, options.knownVariables)) return false
    // Without a prompt from the user, the model can only know the fields it was shown.
    const seen = key === 'apiKeyName' || key === 'apiKeyLocation'
    const isVariable = /^\{\{.*\}\}$/.test(value.trim())
    return options.fromPrompt || seen || isVariable || !current[key as keyof RequestAuth]
  })
  if (!sameType && !usable.some(([key]) => (AUTH_SECRET_FIELDS as readonly string[]).includes(key))) return current
  return { ...current, ...Object.fromEntries(usable), type: reply.type }
}

function restoreJson(reply: unknown, safe: unknown, original: unknown, known: string[]): unknown {
  if (safe === REDACTED) {
    return reply == null || (typeof reply === 'string' && isPlaceholder(reply, known)) ? original : reply
  }
  if (Array.isArray(reply) && Array.isArray(safe) && Array.isArray(original)) {
    return reply.map((item, i) => (i < safe.length ? restoreJson(item, safe[i], original[i], known) : item))
  }
  if (isObject(reply) && isObject(safe) && isObject(original)) {
    const out = { ...reply }
    for (const key of Object.keys(safe)) {
      if (key in reply || safe[key] === REDACTED) out[key] = restoreJson(reply[key], safe[key], original[key], known)
    }
    return out
  }
  return reply
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** The new body, or the current one when the model could not see all of it and secrets can't be put back. */
function mergeBody(reply: ApiRequest['body'], current: ApiRequest, safe: ApiRequest, known: string[]): ApiRequest['body'] {
  const { body } = current
  if (body.type === 'none') return reply
  if (body.type === 'form-data' || body.type === 'binary' || safe.body.content.length > MAX_BODY_SEEN) return body
  if (!safe.body.content.includes(REDACTED)) return { ...body, ...reply }
  if (reply.type !== body.type) return body
  try {
    const restored = restoreJson(JSON.parse(reply.content), JSON.parse(safe.body.content), JSON.parse(body.content), known)
    const content = JSON.stringify(restored, null, 2)
    return content.includes(REDACTED) ? body : { ...body, content }
  } catch {
    return body
  }
}

export function applyGeneratedRequest(result: GeneratedApiRequestResult, options: ApplyGeneratedOptions = {}): Partial<ApiRequest> {
  const { request } = result
  const { current, knownVariables = [] } = options
  const safe = current && redactRequest(current)
  const hiddenUrl = current && safe && safe.url !== current.url
  const url = (!hiddenUrl && request.url) || current?.url || 'https://api.example.com'
  const patch: Partial<ApiRequest> = {
    name: request.name,
    method: request.method,
    url,
    headers: current && safe ? mergePairs(request.headers, current.headers, safe.headers, knownVariables) : toPairs(request.headers),
    queryParams:
      current && safe ? mergePairs(request.queryParams, current.queryParams, safe.queryParams, knownVariables) : toPairs(request.queryParams),
    pathParams: syncPathParams(url, current?.pathParams),
    body: current && safe ? mergeBody(request.body, current, safe, knownVariables) : request.body,
    auth: current ? mergeAuth(request.auth, current.auth, options) : request.auth
  }
  const notes = result.notes?.trim()
  if (notes) patch.description = notes
  return patch
}
