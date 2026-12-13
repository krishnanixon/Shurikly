/**
 * `shurikly run`: load a collection folder, pick variables, run every iteration through the shared
 * runner loop with the Node engine, and hand the results to the reporters.
 */
import { promises as fs } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { ApiCollection, ApiRequest, ResolvedHttpRequest } from '@shared/types/api-studio'
import { loadCollectionDirectory } from '@shared/lib/collection-files/node'
import { slugify } from '@shared/lib/collection-files'
import { getFolderPath, getDescendantFolderIds } from '@shared/lib/runner/folder-tree'
import { runRequests, type RunnerEngine, type RunnerItemEvent } from '@shared/lib/runner/run'
import { isSensitiveKey, REDACTED } from '@shared/lib/redact-secrets'
import type { ReporterName, RunOptions } from './args'
import { parseDataFile, planIterations, type DataRow } from './data-file'
import {
  applyEnvVars,
  findEnvironment,
  loadCollectionEnvironment,
  parseEnvironmentFile,
  type LoadedEnvironment
} from './environment'
import { createNodeEngine } from './engine'
import { createConsoleReporter } from './reporters/console'
import { renderHtmlReport } from './reporters/html'
import { renderJsonReport } from './reporters/json'
import { renderJunitReport } from './reporters/junit'
import { computeStats, type RunItem, type RunIteration, type RunResult } from './types'

export const EXIT_OK = 0
export const EXIT_FAILURES = 1
export const EXIT_USAGE = 2

/** Bad configuration (missing folder, unknown environment, unreadable file). Exit code 2. */
export class ConfigError extends Error {}

export interface CliIo {
  stdout: (text: string) => void
  stderr: (text: string) => void
  cwd: string
  env: Record<string, string | undefined>
  /** Colour only on a terminal. */
  isTTY: boolean
  /** Swappable for tests. */
  createEngine?: typeof createNodeEngine
}

const DEFAULT_EXPORTS: Record<Exclude<ReporterName, 'cli'>, string> = {
  json: 'shurikly-reports/report.json',
  junit: 'shurikly-reports/report.xml',
  html: 'shurikly-reports/report.html'
}

const RENDERERS: Record<Exclude<ReporterName, 'cli'>, (result: RunResult) => string> = {
  json: renderJsonReport,
  junit: renderJunitReport,
  html: renderHtmlReport
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await fs.stat(path)).isFile()
  } catch {
    return false
  }
}

async function readText(path: string, what: string): Promise<string> {
  try {
    return await fs.readFile(path, 'utf8')
  } catch (error) {
    throw new ConfigError(
      `Could not read ${what} ${path}: ${error instanceof Error ? error.message : error}`
    )
  }
}

async function loadEnvironment(
  query: string,
  collectionEnvs: Parameters<typeof findEnvironment>[0],
  cwd: string
): Promise<LoadedEnvironment> {
  const path = resolve(cwd, query)
  if (await isFile(path)) {
    try {
      return parseEnvironmentFile(path, await readText(path, 'environment file'))
    } catch (error) {
      if (error instanceof ConfigError) throw error
      throw new ConfigError(
        `Could not parse environment file ${path}: ${error instanceof Error ? error.message : error}`
      )
    }
  }
  const found = findEnvironment(collectionEnvs, query)
  if (!found) {
    const names = collectionEnvs.map((env) => env.name)
    throw new ConfigError(
      `No environment "${query}" in the collection and no such file.` +
        (names.length
          ? ` Available: ${names.join(', ')}`
          : ' The collection has no environments/ folder.')
    )
  }
  return loadCollectionEnvironment(found)
}

/** Requests under the `--folder` paths, in collection order. */
export function selectRequests(collection: ApiCollection, folders: string[]): ApiRequest[] {
  if (folders.length === 0) return [...collection.requests]
  const normalize = (path: string) =>
    path
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean)
  const matches = (folderId: string, wanted: string[]) => {
    const names = getFolderPath(collection.folders, folderId)
    if (names.length !== wanted.length) return false
    return names.every(
      (name, i) =>
        name.toLowerCase() === wanted[i].toLowerCase() ||
        slugify(name, '') === wanted[i].toLowerCase()
    )
  }
  const selected = new Set<string>()
  for (const query of folders) {
    const wanted = normalize(query)
    let hits = collection.folders.filter((folder) => matches(folder.id, wanted))
    // A single name may also point at a nested folder, when it is unambiguous.
    if (hits.length === 0 && wanted.length === 1) {
      hits = collection.folders.filter(
        (folder) =>
          folder.name.toLowerCase() === wanted[0].toLowerCase() ||
          slugify(folder.name, '') === wanted[0].toLowerCase()
      )
      if (hits.length > 1) {
        throw new ConfigError(
          `--folder "${query}" matches ${hits.length} folders: ${hits
            .map((f) => getFolderPath(collection.folders, f.id).join('/'))
            .join(', ')}. Use the full path.`
        )
      }
    }
    if (hits.length === 0) {
      const available = collection.folders.map((f) =>
        getFolderPath(collection.folders, f.id).join('/')
      )
      throw new ConfigError(
        `No folder "${query}" in the collection.` +
          (available.length ? ` Folders: ${available.join(', ')}` : ' It has no folders.')
      )
    }
    for (const hit of hits)
      for (const id of getDescendantFolderIds(collection.folders, hit.id)) selected.add(id)
  }
  return collection.requests.filter(
    (request) => request.folderId != null && selected.has(request.folderId)
  )
}

/** Hides secret values in everything the reporters print or write. */
export function createMasker(values: string[]): (text: string) => string {
  const secrets = [...new Set(values.filter((v) => v.length >= 4))].sort(
    (a, b) => b.length - a.length
  )
  if (secrets.length === 0) return (text) => text
  return (text) => secrets.reduce((out, secret) => out.split(secret).join(REDACTED), text)
}

/** The URL as sent, with credentials and sensitive query values hidden. */
export function displayUrl(request: ApiRequest, resolved?: ResolvedHttpRequest): string {
  if (!resolved) return request.url
  let url: URL
  try {
    url = new URL(resolved.url)
  } catch {
    return resolved.url
  }
  if (url.password) url.password = REDACTED
  const authParam =
    request.auth?.type === 'apiKey' && request.auth.apiKeyLocation === 'query'
      ? request.auth.apiKeyName
      : undefined
  for (const [key, value] of Object.entries(resolved.params)) {
    url.searchParams.append(key, key === authParam || isSensitiveKey(key) ? REDACTED : value)
  }
  return url.toString()
}

async function writeReport(path: string, contents: string): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true })
  await fs.writeFile(path, contents, 'utf8')
}

export async function runCommand(options: RunOptions, io: CliIo): Promise<number> {
  const collectionDir = resolve(io.cwd, options.collectionDir)
  try {
    if (!(await fs.stat(collectionDir)).isDirectory()) throw new Error()
  } catch {
    throw new ConfigError(`Collection folder not found: ${collectionDir}`)
  }

  const parsed = await loadCollectionDirectory(collectionDir)
  if (!parsed.collection) {
    throw new ConfigError(
      `Could not open the collection in ${collectionDir}: ${parsed.fatal ?? 'shurikly.collection.yaml is missing'}`
    )
  }
  const collection = parsed.collection
  const warnings = parsed.errors.map((error) => `Skipped ${error.path}: ${error.message}`)

  let environment: LoadedEnvironment | undefined
  if (options.env) environment = await loadEnvironment(options.env, parsed.environments, io.cwd)
  const { variables, missing } = applyEnvVars(environment?.variables ?? {}, options.envVars, io.env)
  if (missing.length) {
    throw new ConfigError(
      `--env-var ${missing.join(', ')}: not set in the environment (use KEY=VALUE or export it)`
    )
  }
  const overridden = new Set(options.envVars.map((v) => v.key))
  for (const key of environment?.emptySecrets ?? []) {
    if (!overridden.has(key))
      warnings.push(`Secret variable "${key}" has no value; pass it with --env-var ${key}=…`)
  }

  let rows: DataRow[] | null = null
  if (options.data) {
    const path = resolve(io.cwd, options.data)
    try {
      rows = parseDataFile(path, await readText(path, 'data file'))
    } catch (error) {
      if (error instanceof ConfigError) throw error
      throw new ConfigError(
        `Could not parse data file ${path}: ${error instanceof Error ? error.message : error}`
      )
    }
    if (rows.length === 0) throw new ConfigError(`Data file ${path} has no rows`)
  }
  const plan = planIterations(rows, options.iterations)

  let requests = selectRequests(collection, options.folders)
  const sockets = requests.filter((r) => r.requestType === 'websocket').length
  if (sockets) {
    warnings.push(
      `Skipped ${sockets} WebSocket request${sockets === 1 ? '' : 's'} (the runner sends HTTP and GraphQL requests)`
    )
    requests = requests.filter((r) => r.requestType !== 'websocket')
  }
  if (requests.length === 0) throw new ConfigError('No requests to run')

  for (const [flag, path] of [
    ...options.ca.map((p) => ['--ca', p] as const),
    ['--cert', options.cert],
    ['--key', options.key],
    ['--pfx', options.pfx]
  ] as const) {
    if (path && !(await isFile(resolve(io.cwd, path))))
      throw new ConfigError(`${flag}: file not found: ${path}`)
  }

  const secretKeys = new Set([
    ...(environment?.secretKeys ?? []),
    ...Object.keys(variables).filter(isSensitiveKey)
  ])
  const mask = createMasker(
    [...secretKeys].map((key) => variables[key] ?? '').concat(options.passphrase ?? '')
  )

  const consoleReporter = options.reporters.includes('cli')
    ? createConsoleReporter({
        write: io.stdout,
        color: options.color && io.isTTY && !io.env.NO_COLOR
      })
    : null
  consoleReporter?.start({
    collection: collection.name,
    environment: environment?.name,
    requests: requests.length,
    iterations: plan.length
  })
  for (const warning of warnings) consoleReporter?.warning(warning)

  const engine: RunnerEngine & { close: () => Promise<void> } = (
    io.createEngine ?? createNodeEngine
  )({
    insecure: options.insecure,
    ca: options.ca.map((p) => resolve(io.cwd, p)),
    cert: options.cert && resolve(io.cwd, options.cert),
    key: options.key && resolve(io.cwd, options.key),
    pfx: options.pfx && resolve(io.cwd, options.pfx),
    passphrase: options.passphrase,
    proxy: options.proxy,
    proxyBypass: options.proxyBypass,
    env: io.env
  })

  const startedAt = new Date()
  const started = performance.now()
  const iterations: RunIteration[] = []
  let bailed = false
  let carried = variables
  try {
    for (let index = 0; index < plan.length; index++) {
      const row = plan[index]
      const iteration: RunIteration = { index, ...(row ? { data: row } : {}), items: [] }
      iterations.push(iteration)
      consoleReporter?.iteration(index, plan.length)

      const toItem = (event: RunnerItemEvent): RunItem => ({
        iteration: index,
        requestId: event.request.id,
        name: event.request.name,
        folderPath: event.request.folderId
          ? getFolderPath(collection.folders, event.request.folderId)
          : [],
        method: event.resolved?.method ?? event.request.method,
        url: mask(displayUrl(event.request, event.resolved)),
        ok: event.result.ok,
        status: event.result.status,
        statusText: event.response?.statusText ?? '',
        timeMs: event.result.timeMs,
        sizeBytes: event.response?.sizeBytes ?? 0,
        ...(event.result.error ? { error: mask(event.result.error) } : {}),
        tests: event.result.testResults.map((t) => ({
          name: mask(t.name),
          passed: t.passed,
          ...(t.error ? { error: mask(t.error) } : {})
        })),
        logs: event.logs.map((log) => ({ level: log.level, message: mask(log.message) }))
      })

      const { report, variables: after } = await runRequests(requests, {
        engine,
        collectionName: collection.name,
        scopeLabel: options.folders.length ? options.folders.join(', ') : 'Entire collection',
        variables: { ...carried, ...(row ?? {}) },
        collection,
        delayMs: options.delayMs,
        stopOnFail: options.bail,
        timeoutMs: options.timeoutMs,
        onItem: (event) => {
          const item = toItem(event)
          iteration.items.push(item)
          consoleReporter?.item(item)
        }
      })
      carried = after
      if (report.stoppedEarly) {
        bailed = true
        break
      }
      if (options.delayMs > 0 && index < plan.length - 1)
        await new Promise((r) => setTimeout(r, options.delayMs))
    }
  } finally {
    await engine.close()
  }

  const result: RunResult = {
    collection: { name: collection.name, path: collectionDir },
    ...(environment ? { environment: environment.name } : {}),
    startedAt: startedAt.toISOString(),
    durationMs: Math.round(performance.now() - started),
    iterations,
    stats: computeStats(iterations),
    bailed,
    warnings
  }
  consoleReporter?.end(result)

  let writeFailed = false
  for (const name of options.reporters) {
    if (name === 'cli') continue
    const path = resolve(io.cwd, options.reporterExports[name] ?? DEFAULT_EXPORTS[name])
    try {
      await writeReport(path, RENDERERS[name](result))
      if (consoleReporter) io.stdout(`${name} report: ${path}\n`)
    } catch (error) {
      writeFailed = true
      io.stderr(
        `Could not write the ${name} report to ${path}: ${error instanceof Error ? error.message : error}\n`
      )
    }
  }

  if (writeFailed) return EXIT_USAGE
  const failed = result.stats.requests.failed > 0 || result.stats.tests.failed > 0
  return failed ? EXIT_FAILURES : EXIT_OK
}
