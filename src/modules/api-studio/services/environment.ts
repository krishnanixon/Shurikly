import { v4 as uuidv4 } from 'uuid'
import type { ApiEnvironment, ApiRequest, KeyValuePair, RequestAuth } from '../types/api.types'

const VARIABLE_PATTERN = /\{\{\s*([\w.-]+)\s*\}\}/g

export function enabledVariableMap(variables: KeyValuePair[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const v of variables) {
    if (v.enabled && v.key.trim()) map[v.key.trim()] = v.value
  }
  return map
}

/**
 * Applies what a script did to the environment (`pm.environment.set/unset`): changed values are
 * updated, new keys are added. Returns `null` when nothing changed.
 */
export function applyVariableChanges(
  variables: KeyValuePair[],
  before: Record<string, string>,
  after: Record<string, string>
): KeyValuePair[] | null {
  let changed = false
  const next = variables.map((v) => {
    const key = v.key.trim()
    if (!v.enabled || !(key in before) || after[key] === before[key]) return v
    changed = true
    return key in after ? { ...v, value: after[key] } : { ...v, enabled: false }
  })
  for (const [key, value] of Object.entries(after)) {
    if (key in before) continue
    changed = true
    // The key may have been added by hand while the script was running.
    const index = next.findIndex((v) => v.enabled && v.key.trim() === key)
    if (index >= 0) next[index] = { ...next[index], value }
    else next.push({ id: uuidv4(), key, value, enabled: true })
  }
  return changed ? next : null
}

/** Replaces every `{{key}}` occurrence in `input` using `variables`. Unknown keys are left untouched. */
export function substituteVariables(input: string, variables: Record<string, string>): string {
  if (!input) return input
  return input.replace(VARIABLE_PATTERN, (match, key: string) => (key in variables ? variables[key] : match))
}

function substitutePairs(pairs: KeyValuePair[], variables: Record<string, string>): KeyValuePair[] {
  return pairs.map((p) => ({ ...p, key: substituteVariables(p.key, variables), value: substituteVariables(p.value, variables) }))
}

export function substituteAuth(auth: RequestAuth, variables: Record<string, string>): RequestAuth {
  const next = { ...auth }
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === 'string') {
      ;(next as Record<string, unknown>)[key] = substituteVariables(value, variables)
    }
  }
  return next
}

/**
 * Applies `{{variable}}` substitution across every string field of a request
 * (url, headers, params, body content, auth) before it's resolved/sent.
 * Returns a new `ApiRequest`; the original is left untouched.
 */
export function applyEnvironmentVariables(request: ApiRequest, variables: Record<string, string>): ApiRequest {
  if (Object.keys(variables).length === 0) return request

  return {
    ...request,
    url: substituteVariables(request.url, variables),
    headers: substitutePairs(request.headers, variables),
    queryParams: substitutePairs(request.queryParams, variables),
    pathParams: request.pathParams ? substitutePairs(request.pathParams, variables) : request.pathParams,
    body: {
      ...request.body,
      content: substituteVariables(request.body.content, variables),
      formData: request.body.formData?.map((f) => ({
        ...f,
        key: substituteVariables(f.key, variables),
        value: substituteVariables(f.value, variables)
      }))
    },
    auth: substituteAuth(request.auth, variables),
    graphql: request.graphql
      ? {
          ...request.graphql,
          query: substituteVariables(request.graphql.query, variables),
          variables: substituteVariables(request.graphql.variables, variables),
          operationName: request.graphql.operationName
            ? substituteVariables(request.graphql.operationName, variables)
            : request.graphql.operationName
        }
      : request.graphql
  }
}

export function createEmptyEnvironment(name = 'New Environment'): Omit<ApiEnvironment, 'id'> {
  const now = new Date().toISOString()
  return { name, variables: [], createdAt: now, updatedAt: now }
}

/** Returns every `{{key}}` token referenced by a request, for "undefined variable" hints. */
export function extractVariableNames(request: ApiRequest): string[] {
  const names = new Set<string>()
  const scan = (value?: string) => {
    if (!value) return
    for (const match of value.matchAll(VARIABLE_PATTERN)) names.add(match[1])
  }
  scan(request.url)
  request.headers.forEach((h) => (scan(h.key), scan(h.value)))
  request.queryParams.forEach((p) => (scan(p.key), scan(p.value)))
  request.pathParams?.forEach((p) => (scan(p.key), scan(p.value)))
  scan(request.body.content)
  scan(request.graphql?.query)
  scan(request.graphql?.variables)
  scan(request.graphql?.operationName)
  for (const value of Object.values(request.auth)) {
    if (typeof value === 'string') scan(value)
  }
  return [...names]
}

/** Serialises an environment to the Postman environment JSON shape (`{ name, values: [...] }`). */
export function exportEnvironmentJson(env: Pick<ApiEnvironment, 'name' | 'variables'>): string {
  return JSON.stringify(
    {
      name: env.name,
      values: env.variables.map((v) => ({
        key: v.key,
        value: v.value,
        enabled: v.enabled,
        type: v.secret ? 'secret' : 'default'
      }))
    },
    null,
    2
  )
}

function toVariables(values: unknown): KeyValuePair[] {
  if (Array.isArray(values)) {
    return values
      .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object' && typeof (v as { key?: unknown }).key === 'string')
      .map((v) => ({
        id: uuidv4(),
        key: v.key as string,
        value: v.value == null ? '' : String(v.value),
        enabled: v.enabled !== false,
        ...(v.type === 'secret' ? { secret: true } : {})
      }))
  }
  if (values && typeof values === 'object') {
    // Plain `{ "key": "value" }` map.
    return Object.entries(values as Record<string, unknown>).map(([key, value]) => ({
      id: uuidv4(),
      key,
      value: value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value),
      enabled: true
    }))
  }
  return []
}

/**
 * Parses environment JSON: a Postman environment (`{ name, values: [...] }`), an array of them,
 * or a plain `{ key: value }` map. Throws a readable error when nothing usable is found.
 */
export function parseEnvironmentJson(text: string, fallbackName = 'Imported Environment'): Array<{ name: string; variables: KeyValuePair[] }> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('File is not valid JSON')
  }
  const items = Array.isArray(data) ? data : [data]
  const result: Array<{ name: string; variables: KeyValuePair[] }> = []
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const isPostman = 'values' in obj || 'variables' in obj
    const variables = toVariables(isPostman ? (obj.values ?? obj.variables) : obj)
    const name = isPostman && typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : fallbackName
    result.push({ name, variables })
  }
  if (result.length === 0) throw new Error('No environment found in file')
  return result
}

/** True for a Postman environment export: has `values` and is not a collection. */
export function isEnvironmentJson(text: string): boolean {
  const t = text.trim()
  if (!t.startsWith('{')) return false
  try {
    const obj = JSON.parse(t) as Record<string, unknown>
    return Array.isArray(obj.values) && !Array.isArray(obj.item) && !Array.isArray(obj.requests)
  } catch {
    return false
  }
}

/** Variables to ship with a collection export: its own environment, else the active one. */
export function variablesForCollectionExport(
  collectionId: string,
  environments: ApiEnvironment[],
  activeEnvironmentId: string | null,
  redactSecrets: boolean
): KeyValuePair[] {
  const env =
    environments.find((e) => e.collectionId === collectionId) ?? environments.find((e) => e.id === activeEnvironmentId)
  if (!env) return []
  return env.variables.filter((v) => v.key.trim()).map((v) => (redactSecrets && v.secret ? { ...v, value: '' } : v))
}
