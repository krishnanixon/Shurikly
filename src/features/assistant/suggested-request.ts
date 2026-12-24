import type { ApiRequest, HttpMethod } from '@shared/types/api-studio'
import { createEmptyKeyValue, createEmptyRequest } from '@/modules/api-studio/services/requestBuilder'
import { validateCurl } from '@/modules/api-studio/services/curlParser'

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

export interface SuggestedRequest {
  name?: unknown
  method?: unknown
  url?: unknown
  headers?: unknown
  body?: unknown
}

export interface CheckTarget {
  name: string
  method?: string
}

export type MessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'api'; request: SuggestedRequest }
  | { kind: 'overview'; markdown: string }
  | { kind: 'document'; markdown: string }
  | { kind: 'check'; target: CheckTarget }

function toPart(language: string, body: string): MessagePart | null {
  if (language === 'overview' || language === 'document') return body.trim() ? { kind: language, markdown: body.trim() } : null
  try {
    const data = JSON.parse(body) as SuggestedRequest
    if (language === 'api') return typeof data?.url === 'string' && data.url.trim() ? { kind: 'api', request: data } : null
    return typeof data?.name === 'string' ? { kind: 'check', target: { name: data.name, method: typeof data.method === 'string' ? data.method : undefined } } : null
  } catch {
    return null
  }
}

/** Splits a reply around its api / check / overview / document blocks; an unusable block stays as text. */
export function splitReply(text: string): MessagePart[] {
  const parts: MessagePart[] = []
  let last = 0
  // Overviews use ~~~ so they can contain ``` code samples.
  for (const match of text.matchAll(/^(```|~~~)(api|check|overview|document)[ \t]*\n([\s\S]*?)^\1[ \t]*$/gm)) {
    const part = toPart(match[2], match[3])
    if (!part) continue
    parts.push({ kind: 'text', text: text.slice(last, match.index) }, part)
    last = match.index + match[0].length
  }
  parts.push({ kind: 'text', text: text.slice(last) })
  return parts.filter((p) => p.kind !== 'text' || p.text.trim())
}

export function toApiRequest(input: SuggestedRequest): ApiRequest {
  const url = String(input.url ?? '').trim()
  const method = METHODS.find((m) => m === String(input.method ?? '').toUpperCase()) ?? 'GET'
  const request = createEmptyRequest(String(input.name || `${method} ${url}`).slice(0, 120))
  const headers = (Array.isArray(input.headers) ? input.headers : [])
    .filter((h): h is { key: string; value?: unknown } => typeof h?.key === 'string' && Boolean(h.key.trim()))
    .map((h) => ({ ...createEmptyKeyValue(), key: h.key, value: String(h.value ?? '') }))
  const body = typeof input.body === 'string' ? input.body : input.body ? JSON.stringify(input.body, null, 2) : ''
  let json = false
  try {
    json = Boolean(body) && typeof JSON.parse(body) === 'object'
  } catch {
    json = false
  }
  return {
    ...request,
    method,
    url,
    headers: headers.length ? headers : request.headers,
    body: body ? { ...request.body, type: json ? 'json' : 'text', content: body } : request.body
  }
}

/** The "Add API" box accepts a URL or a whole cURL command. */
export function requestFromInput(input: string, method: HttpMethod): ApiRequest {
  const text = input.trim()
  if (!/^curl\s/i.test(text)) return toApiRequest({ url: text, method })
  const parsed = validateCurl(text)
  if (!parsed.ok) throw new Error(`Invalid cURL: ${parsed.error}`)
  return { ...createEmptyRequest(parsed.request.name || 'Imported API'), ...parsed.request }
}
