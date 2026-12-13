/** Picks the run's variables: an environment (by name or file), then --env-var overrides. */
import { basename } from 'node:path'
import type { ApiEnvironment, KeyValuePair } from '@shared/types/api-studio'
import { fromYaml, slugify } from '@shared/lib/collection-files'

export interface LoadedEnvironment {
  name: string
  variables: Record<string, string>
  /** Keys marked secret; their values are masked in reports. */
  secretKeys: string[]
  /** Secret keys that have no value (secrets are never stored in collection files). */
  emptySecrets: string[]
}

function fromPairs(name: string, pairs: KeyValuePair[]): LoadedEnvironment {
  const variables: Record<string, string> = {}
  const secretKeys: string[] = []
  const emptySecrets: string[] = []
  for (const pair of pairs) {
    const key = pair.key.trim()
    if (!pair.enabled || !key) continue
    variables[key] = pair.value
    if (pair.secret) secretKeys.push(key)
    if (pair.secret && !pair.value) emptySecrets.push(key)
  }
  return { name, variables, secretKeys, emptySecrets }
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'string'
    ? value
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
}

/**
 * An environment file: Shurikly's `environments/<name>.yaml` (`variables:` list), a Postman
 * environment export (`values:` list), or a flat `{ key: value }` object in JSON or YAML.
 */
export function parseEnvironmentFile(fileName: string, text: string): LoadedEnvironment {
  const doc = fromYaml(text.replace(/^\uFEFF/, ''))
  const fallbackName = basename(fileName)
    .replace(/\.(ya?ml|json)$/i, '')
    .replace(/\.postman_environment$/i, '')
  const name = typeof doc.name === 'string' && doc.name.trim() ? doc.name : fallbackName
  const list = Array.isArray(doc.variables)
    ? doc.variables
    : Array.isArray(doc.values)
      ? doc.values
      : null
  if (list) {
    const pairs: KeyValuePair[] = []
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue
      const item = entry as Record<string, unknown>
      if (typeof item.key !== 'string') continue
      pairs.push({
        id: item.key,
        key: item.key,
        value: asText(item.value),
        enabled: item.enabled !== false,
        secret: item.secret === true || item.type === 'secret'
      })
    }
    return fromPairs(name, pairs)
  }
  const variables: Record<string, string> = {}
  for (const [key, value] of Object.entries(doc)) variables[key] = asText(value)
  return { name: fallbackName, variables, secretKeys: [], emptySecrets: [] }
}

/** Finds a collection environment by name (case-insensitive) or by its file name. */
export function findEnvironment(
  environments: ApiEnvironment[],
  query: string
): ApiEnvironment | undefined {
  const wanted = query.trim().toLowerCase()
  return (
    environments.find((env) => env.name.trim().toLowerCase() === wanted) ??
    environments.find((env) => slugify(env.name, 'environment') === slugify(query, ''))
  )
}

export function loadCollectionEnvironment(environment: ApiEnvironment): LoadedEnvironment {
  return fromPairs(environment.name, environment.variables)
}

/**
 * `--env-var` values on top of the environment. A bare `KEY` reads the process environment, so a
 * CI secret never has to appear on the command line.
 */
export function applyEnvVars(
  variables: Record<string, string>,
  envVars: Array<{ key: string; value?: string }>,
  processEnv: Record<string, string | undefined>
): { variables: Record<string, string>; missing: string[] } {
  const next = { ...variables }
  const missing: string[] = []
  for (const { key, value } of envVars) {
    if (value !== undefined) {
      next[key] = value
    } else if (processEnv[key] !== undefined) {
      next[key] = processEnv[key] as string
    } else {
      missing.push(key)
    }
  }
  return { variables: next, missing }
}
