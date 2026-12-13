import { describe, expect, it } from 'vitest'
import { parseArgs, UsageError, type RunOptions } from '../cli/args'
import { parseCsv, parseDataFile, parseJsonRows, planIterations } from '../cli/data-file'
import { applyEnvVars, findEnvironment, parseEnvironmentFile } from '../cli/environment'
import { proxySettingsFromEnv } from '@shared/lib/network/proxy'
import type { ApiEnvironment } from '@shared/types/api-studio'

function run(argv: string[]): RunOptions {
  const parsed = parseArgs(['run', ...argv])
  if (parsed.command !== 'run') throw new Error(`expected run, got ${parsed.command}`)
  return parsed.options
}

describe('parseArgs', () => {
  it('uses defaults for a bare run', () => {
    expect(run(['./api'])).toEqual({
      collectionDir: './api',
      env: undefined,
      envVars: [],
      folders: [],
      iterations: undefined,
      data: undefined,
      delayMs: 0,
      timeoutMs: undefined,
      bail: false,
      insecure: false,
      ca: [],
      cert: undefined,
      key: undefined,
      pfx: undefined,
      passphrase: undefined,
      proxy: undefined,
      proxyBypass: undefined,
      reporters: ['cli'],
      reporterExports: {},
      color: true
    })
  })

  it('reads every flag, in both --flag value and --flag=value forms', () => {
    const options = run([
      'api',
      '--env=staging',
      '--env-var',
      'token=a=b',
      '--env-var',
      'SECRET',
      '--folder',
      'users',
      '--folder=users/admin',
      '-n',
      '3',
      '--data',
      'rows.csv',
      '--delay',
      '50',
      '--timeout=2000',
      '--bail',
      '--insecure',
      '--ca',
      'a.pem',
      '--ca',
      'b.pem',
      '--cert',
      'c.pem',
      '--key',
      'k.pem',
      '--passphrase',
      'pw',
      '--proxy',
      'http://proxy:8080',
      '--proxy-bypass',
      'localhost',
      '--reporter',
      'cli,junit',
      '--reporter-html-export',
      'out/report.html',
      '--no-color'
    ])
    expect(options).toMatchObject({
      env: 'staging',
      envVars: [{ key: 'token', value: 'a=b' }, { key: 'SECRET' }],
      folders: ['users', 'users/admin'],
      iterations: 3,
      data: 'rows.csv',
      delayMs: 50,
      timeoutMs: 2000,
      bail: true,
      insecure: true,
      ca: ['a.pem', 'b.pem'],
      cert: 'c.pem',
      key: 'k.pem',
      passphrase: 'pw',
      proxy: 'http://proxy:8080',
      proxyBypass: 'localhost',
      // An export path turns its reporter on.
      reporters: ['cli', 'junit', 'html'],
      reporterExports: { html: 'out/report.html' },
      color: false
    })
  })

  it('handles help and version', () => {
    expect(parseArgs([])).toEqual({ command: 'help', topic: undefined })
    expect(parseArgs(['--help'])).toEqual({ command: 'help', topic: undefined })
    expect(parseArgs(['help', 'run'])).toEqual({ command: 'help', topic: 'run' })
    expect(parseArgs(['run', '--help'])).toEqual({ command: 'help', topic: 'run' })
    expect(parseArgs(['--version'])).toEqual({ command: 'version' })
  })

  it('accepts a path that starts with a dash after --', () => {
    expect(run(['--', '-odd-dir']).collectionDir).toBe('-odd-dir')
  })

  it.each([
    [['deploy'], /Unknown command/],
    [['run'], /Missing the collection folder/],
    [['run', 'a', 'b'], /Unexpected argument "b"/],
    [['run', 'a', '--nope'], /Unknown option --nope/],
    [['run', 'a', '-x'], /Unknown option -x/],
    [['run', 'a', '--env'], /--env needs a value/],
    [['run', 'a', '--iterations', '0'], /at least 1/],
    [['run', 'a', '--iterations', '2.5'], /whole number/],
    [['run', 'a', '--delay', '-1'], /needs a value|whole number/],
    [['run', 'a', '--bail=yes'], /does not take a value/],
    [['run', 'a', '--reporter', 'xml'], /Unknown reporter "xml"/],
    [['run', 'a', '--reporter-cli-export', 'x'], /Unknown reporter in --reporter-cli-export/],
    [['run', 'a', '--env-var', '=x'], /KEY=VALUE/],
    [['run', 'a', '--cert', 'c.pem'], /--cert and --key/],
    [['run', 'a', '--pfx', 'p.pfx', '--cert', 'c', '--key', 'k'], /either --pfx/]
  ])('rejects %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(UsageError)
    expect(() => parseArgs(argv)).toThrow(message)
  })
})

describe('data files', () => {
  it('parses CSV with quotes, escaped quotes, commas, CRLF, BOM and blank lines', () => {
    const csv = '\uFEFFname,note\r\nAda,"says ""hi"", twice"\r\n\r\n"Hopper, Grace","multi\nline"\n'
    expect(parseCsv(csv)).toEqual([
      { name: 'Ada', note: 'says "hi", twice' },
      { name: 'Hopper, Grace', note: 'multi\nline' }
    ])
  })

  it('fills missing CSV fields with empty strings and rejects extra ones', () => {
    expect(parseCsv('a,b\n1\n')).toEqual([{ a: '1', b: '' }])
    expect(() => parseCsv('a\n1,2\n')).toThrow(/Row 2 has 2 fields/)
    expect(() => parseCsv('a\n"open\n')).toThrow(/Unterminated/)
  })

  it('parses JSON rows and stringifies values', () => {
    expect(parseJsonRows('[{"id":1,"ok":true,"tags":["a"],"none":null}]')).toEqual([
      { id: '1', ok: 'true', tags: '["a"]', none: '' }
    ])
    expect(() => parseJsonRows('{"a":1}')).toThrow(/array/)
    expect(() => parseJsonRows('[1]')).toThrow(/not an object/)
  })

  it('picks the parser from the extension, or sniffs it', () => {
    expect(parseDataFile('rows.json', '[{"a":"1"}]')).toEqual([{ a: '1' }])
    expect(parseDataFile('rows.csv', 'a\n1')).toEqual([{ a: '1' }])
    expect(parseDataFile('rows.txt', '[{"a":"2"}]')).toEqual([{ a: '2' }])
  })

  it('plans one iteration per row, or repeats the last row', () => {
    const rows = [{ n: '1' }, { n: '2' }]
    expect(planIterations(rows, undefined)).toEqual(rows)
    expect(planIterations(rows, 3)).toEqual([{ n: '1' }, { n: '2' }, { n: '2' }])
    expect(planIterations(rows, 1)).toEqual([{ n: '1' }])
    expect(planIterations(null, undefined)).toEqual([undefined])
    expect(planIterations(null, 2)).toEqual([undefined, undefined])
  })
})

describe('environments and variables', () => {
  it('reads a Shurikly environment file and notes empty secrets', () => {
    const env = parseEnvironmentFile(
      'staging.yaml',
      'name: Staging\nvariables:\n  - key: baseUrl\n    value: https://s\n  - key: token\n    secret: true\n  - key: off\n    value: x\n    enabled: false\n'
    )
    expect(env).toEqual({
      name: 'Staging',
      variables: { baseUrl: 'https://s', token: '' },
      secretKeys: ['token'],
      emptySecrets: ['token']
    })
  })

  it('reads a Postman environment export and a flat object', () => {
    const postman = parseEnvironmentFile(
      'dev.postman_environment.json',
      JSON.stringify({
        name: 'Dev',
        values: [
          { key: 'a', value: '1', enabled: true },
          { key: 'k', value: 's', type: 'secret' }
        ]
      })
    )
    expect(postman).toMatchObject({
      name: 'Dev',
      variables: { a: '1', k: 's' },
      secretKeys: ['k'],
      emptySecrets: []
    })
    expect(parseEnvironmentFile('ci.json', '{"a": 1, "b": "x"}')).toMatchObject({
      name: 'ci',
      variables: { a: '1', b: 'x' }
    })
  })

  it('finds a collection environment by name or file name', () => {
    const envs = [
      { id: '1', name: 'Local Dev', variables: [], createdAt: '', updatedAt: '' }
    ] as ApiEnvironment[]
    expect(findEnvironment(envs, 'local dev')?.id).toBe('1')
    expect(findEnvironment(envs, 'local-dev')?.id).toBe('1')
    expect(findEnvironment(envs, 'prod')).toBeUndefined()
  })

  it('applies --env-var values and reads bare keys from the process environment', () => {
    expect(
      applyEnvVars(
        { a: '1', b: '2' },
        [{ key: 'b', value: 'x' }, { key: 'TOKEN' }, { key: 'MISSING' }],
        { TOKEN: 't' }
      )
    ).toEqual({ variables: { a: '1', b: 'x', TOKEN: 't' }, missing: ['MISSING'] })
  })

  it('builds proxy settings from HTTP_PROXY / HTTPS_PROXY / NO_PROXY and flags', () => {
    expect(proxySettingsFromEnv({})).toMatchObject({ mode: 'none' })
    expect(
      proxySettingsFromEnv({ https_proxy: 'http://p:1', NO_PROXY: 'localhost' })
    ).toMatchObject({
      mode: 'manual',
      httpProxy: '',
      httpsProxy: 'http://p:1',
      bypass: 'localhost'
    })
    // An explicit --proxy covers both schemes and wins over the environment.
    expect(
      proxySettingsFromEnv({ HTTPS_PROXY: 'http://env:1' }, { httpProxy: 'http://flag:2' })
    ).toMatchObject({
      mode: 'manual',
      httpProxy: 'http://flag:2',
      httpsProxy: ''
    })
  })
})
