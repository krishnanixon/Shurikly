import type {
  ApiCollection,
  ApiExecutionResult,
  ApiRequest,
  ResolvedHttpRequest
} from '../../types/api-studio'
import { resolveRequest } from './request-builder'
import { applyEnvironmentVariables } from './variables'
import { applyParentInheritance } from './inheritance'
import { interpretGraphQLResult } from './graphql/prepare'

export const DEFAULT_TIMEOUT_MS = 30_000

export function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return trimmed
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** Resolves a request (parent inherit + env vars + auth + query) into its wire-ready form, without sending it. */
export function prepareRequest(
  request: ApiRequest,
  options?: {
    timeoutMs?: number
    variables?: Record<string, string>
    collection?: ApiCollection | null
  }
): ResolvedHttpRequest {
  const inherited = applyParentInheritance(request, options?.collection)
  const withVariables = options?.variables
    ? applyEnvironmentVariables(inherited, options.variables)
    : inherited
  return resolveRequest(
    { ...withVariables, url: normalizeUrl(withVariables.url) },
    { timeoutMs: options?.timeoutMs ?? DEFAULT_TIMEOUT_MS }
  )
}

/** Post-processing that depends on the request type (GraphQL errors in a 200 response). */
export function finishExecution(
  request: ApiRequest,
  result: ApiExecutionResult
): ApiExecutionResult {
  return request.requestType === 'graphql' ? interpretGraphQLResult(result) : result
}
