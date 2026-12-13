/**
 * Argument parsing for `shurikly`. Hand-rolled so the command line has no extra dependencies.
 * `--flag value` and `--flag=value` both work; repeatable flags collect every value.
 */

export const REPORTER_NAMES = ['cli', 'json', 'junit', 'html'] as const
export type ReporterName = (typeof REPORTER_NAMES)[number]

export interface RunOptions {
  collectionDir: string
  env?: string
  /** `KEY=VALUE`, or a bare `KEY` read from the process environment. */
  envVars: Array<{ key: string; value?: string }>
  folders: string[]
  iterations?: number
  data?: string
  delayMs: number
  timeoutMs?: number
  bail: boolean
  insecure: boolean
  ca: string[]
  cert?: string
  key?: string
  pfx?: string
  passphrase?: string
  proxy?: string
  proxyBypass?: string
  reporters: ReporterName[]
  reporterExports: Partial<Record<ReporterName, string>>
  color: boolean
}

export type ParsedCommand =
  | { command: 'help'; topic?: 'run' }
  | { command: 'version' }
  | { command: 'run'; options: RunOptions }

/** Bad flags or values. Exit code 2. */
export class UsageError extends Error {}

type FlagKind = 'string' | 'repeat' | 'boolean' | 'int'

const RUN_FLAGS: Record<string, FlagKind> = {
  env: 'string',
  'env-var': 'repeat',
  folder: 'repeat',
  iterations: 'int',
  data: 'string',
  delay: 'int',
  timeout: 'int',
  bail: 'boolean',
  insecure: 'boolean',
  ca: 'repeat',
  cert: 'string',
  key: 'string',
  pfx: 'string',
  passphrase: 'string',
  proxy: 'string',
  'proxy-bypass': 'string',
  reporter: 'repeat',
  'no-color': 'boolean',
  help: 'boolean'
}

const SHORT_FLAGS: Record<string, string> = {
  e: 'env',
  n: 'iterations',
  d: 'data',
  r: 'reporter',
  h: 'help'
}

const EXPORT_FLAG = /^reporter-([a-z]+)-export$/

function flagKind(name: string): FlagKind | undefined {
  if (RUN_FLAGS[name]) return RUN_FLAGS[name]
  const match = EXPORT_FLAG.exec(name)
  if (match) {
    if (!(REPORTER_NAMES as readonly string[]).includes(match[1]) || match[1] === 'cli') {
      throw new UsageError(`Unknown reporter in --${name}. File reporters: json, junit, html`)
    }
    return 'string'
  }
  return undefined
}

function parseInteger(flag: string, raw: string, min: number): number {
  if (!/^\d+$/.test(raw.trim()))
    throw new UsageError(`--${flag} expects a whole number, got "${raw}"`)
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < min)
    throw new UsageError(`--${flag} must be at least ${min}`)
  return value
}

function parseEnvVar(raw: string): { key: string; value?: string } {
  const index = raw.indexOf('=')
  const key = (index === -1 ? raw : raw.slice(0, index)).trim()
  if (!key)
    throw new UsageError(
      `--env-var expects KEY=VALUE (or KEY to read it from the environment), got "${raw}"`
    )
  return index === -1 ? { key } : { key, value: raw.slice(index + 1) }
}

function parseReporters(values: string[]): ReporterName[] {
  const names: ReporterName[] = []
  for (const value of values) {
    for (const part of value.split(',')) {
      const name = part.trim().toLowerCase()
      if (!name) continue
      if (!(REPORTER_NAMES as readonly string[]).includes(name)) {
        throw new UsageError(`Unknown reporter "${name}". Available: ${REPORTER_NAMES.join(', ')}`)
      }
      if (!names.includes(name as ReporterName)) names.push(name as ReporterName)
    }
  }
  return names
}

export function parseArgs(argv: string[]): ParsedCommand {
  const [first, ...rest] = argv
  if (!first || first === 'help' || first === '--help' || first === '-h') {
    return { command: 'help', topic: rest[0] === 'run' ? 'run' : undefined }
  }
  if (first === '--version' || first === '-v' || first === 'version') return { command: 'version' }
  if (first !== 'run')
    throw new UsageError(`Unknown command "${first}". Try: shurikly run <collection-dir>`)

  const strings: Record<string, string> = {}
  const repeats: Record<string, string[]> = {}
  const booleans = new Set<string>()
  const positionals: string[] = []
  let onlyPositionals = false

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (onlyPositionals || !arg.startsWith('-') || arg === '-') {
      positionals.push(arg)
      continue
    }
    if (arg === '--') {
      onlyPositionals = true
      continue
    }

    let name: string
    let inline: string | undefined
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=')
      name = eq === -1 ? arg.slice(2) : arg.slice(2, eq)
      inline = eq === -1 ? undefined : arg.slice(eq + 1)
    } else {
      name = SHORT_FLAGS[arg.slice(1)] ?? ''
      if (!name) throw new UsageError(`Unknown option ${arg}`)
    }

    const kind = flagKind(name)
    if (!kind)
      throw new UsageError(`Unknown option --${name}. Run "shurikly help run" for the list`)
    if (kind === 'boolean') {
      if (inline !== undefined) throw new UsageError(`--${name} does not take a value`)
      booleans.add(name)
      continue
    }
    let value = inline
    if (value === undefined) {
      if (i + 1 >= rest.length) throw new UsageError(`--${name} needs a value`)
      value = rest[++i]
    }
    if (kind === 'repeat') (repeats[name] ??= []).push(value)
    else strings[name] = value
  }

  if (booleans.has('help')) return { command: 'help', topic: 'run' }
  if (positionals.length === 0)
    throw new UsageError('Missing the collection folder. Usage: shurikly run <collection-dir>')
  if (positionals.length > 1) throw new UsageError(`Unexpected argument "${positionals[1]}"`)

  if (strings.pfx && (strings.cert || strings.key))
    throw new UsageError('Use either --pfx or --cert/--key, not both')
  if (Boolean(strings.cert) !== Boolean(strings.key))
    throw new UsageError('--cert and --key must be used together')

  const reporterExports: RunOptions['reporterExports'] = {}
  for (const [name, value] of Object.entries(strings)) {
    const match = EXPORT_FLAG.exec(name)
    if (match) reporterExports[match[1] as ReporterName] = value
  }
  const reporters = repeats.reporter ? parseReporters(repeats.reporter) : ['cli' as const]
  if (reporters.length === 0) throw new UsageError('--reporter needs at least one reporter name')
  for (const name of Object.keys(reporterExports) as ReporterName[]) {
    if (!reporters.includes(name)) reporters.push(name)
  }

  return {
    command: 'run',
    options: {
      collectionDir: positionals[0],
      env: strings.env,
      envVars: (repeats['env-var'] ?? []).map(parseEnvVar),
      folders: repeats.folder ?? [],
      iterations:
        strings.iterations !== undefined
          ? parseInteger('iterations', strings.iterations, 1)
          : undefined,
      data: strings.data,
      delayMs: strings.delay !== undefined ? parseInteger('delay', strings.delay, 0) : 0,
      timeoutMs:
        strings.timeout !== undefined ? parseInteger('timeout', strings.timeout, 1) : undefined,
      bail: booleans.has('bail'),
      insecure: booleans.has('insecure'),
      ca: repeats.ca ?? [],
      cert: strings.cert,
      key: strings.key,
      pfx: strings.pfx,
      passphrase: strings.passphrase,
      proxy: strings.proxy,
      proxyBypass: strings['proxy-bypass'],
      reporters,
      reporterExports,
      color: !booleans.has('no-color')
    }
  }
}

export const RUN_HELP = `Usage: shurikly run <collection-dir> [options]

Runs every request in a collection folder (see docs/COLLECTION_FILES.md) and its tests.
Exit code: 0 when every request and test passed, 1 when any failed, 2 for usage or config errors.

Variables
  -e, --env <name|file>         Environment from the collection's environments/ folder (by name),
                                or a file (Shurikly environment YAML, Postman environment JSON,
                                or a flat JSON/YAML object of key: value)
  --env-var KEY=VALUE           Set a variable (repeatable). Use this for secrets.
  --env-var KEY                 Take KEY's value from the process environment
  -d, --data <file>             CSV or JSON array of rows; one iteration per row, columns become variables
  -n, --iterations <n>          Number of iterations (default: rows in --data, else 1)

Selection and timing
  --folder <path>               Only run this folder, e.g. "users" or "users/admin" (repeatable)
  --delay <ms>                  Wait between requests
  --timeout <ms>                Timeout for every request (overrides each request's own)
  --bail                        Stop at the first failed request or test

Network
  --insecure                    Don't verify TLS certificates
  --ca <file>                   Trust an extra CA certificate (PEM, repeatable)
  --cert <file> --key <file>    Client certificate (PEM) for every host
  --pfx <file>                  Client certificate (PKCS#12) for every host
  --passphrase <text>           Passphrase for the client key or PFX
  --proxy <url>                 HTTP(S) proxy for all requests (default: HTTP_PROXY / HTTPS_PROXY)
  --proxy-bypass <list>         Hosts that skip the proxy (default: NO_PROXY)

Output
  -r, --reporter <list>         cli, json, junit, html (comma separated; default: cli)
  --reporter-json-export <path> Where to write the JSON report (default: shurikly-reports/report.json)
  --reporter-junit-export <path>
  --reporter-html-export <path>
  --no-color                    Plain console output (also when NO_COLOR is set or output is not a terminal)
  -h, --help                    Show this help
`

export const MAIN_HELP = `Shurikly command line: run API collections saved as plain files, e.g. in CI.

Usage:
  shurikly run <collection-dir> [options]   Run a collection (shurikly help run for options)
  shurikly --version                        Print the version
  shurikly --help                           Show this help

Shurikly never sends telemetry. The only network traffic is the requests in your collection.
`
