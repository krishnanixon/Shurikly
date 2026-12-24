import type { ApiExecutionResult, ApiRequest } from '@shared/types/api-studio'
import { redactBodyContent, redactHeaderMap, redactRequest } from '@shared/lib/redact-secrets'

const BODY_LIMIT = 3000

/** What the assistant needs to explain a failed request, with credentials removed. */
export function responseContext(request: ApiRequest, response: ApiExecutionResult): string {
  const safe = redactRequest(request)
  const headers = safe.headers.filter((h) => h.enabled && h.key.trim()).map((h) => `${h.key}: ${h.value}`)
  return [
    `Request: ${safe.method} ${safe.url}`,
    headers.length ? `Request headers:\n${headers.join('\n')}` : '',
    safe.body.type !== 'none' && safe.body.content ? `Request body:\n${safe.body.content.slice(0, BODY_LIMIT)}` : '',
    `Status: ${response.status} ${response.statusText}`,
    response.error ? `Error: ${response.error}` : '',
    `Response headers: ${JSON.stringify(redactHeaderMap(response.headers))}`,
    !response.isBinary && response.data ? `Response body:\n${redactBodyContent(response.data).slice(0, BODY_LIMIT)}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}
