/**
 * End-to-end runs of `shurikly run` against tests/fixtures/cli-collection and a local server:
 * in process (exit codes, variables, reporters) and once through the bundled out/cli/shurikly.js.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { main } from '../cli/main'
// @ts-expect-error -- plain .mjs helper shared with scripts/cli-smoke.mjs
import { startFixtureServer } from './fixtures/cli-server.mjs'

const ROOT = resolve(__dirname, '..')
const FIXTURE = join(__dirname, 'fixtures', 'cli-collection')
const TOKEN = 'fixture-token-1234'

let server: { baseUrl: string; close: () => Promise<void> }
let reportDir: string

beforeAll(async () => {
  server = await startFixtureServer({ token: TOKEN })
  reportDir = mkdtempSync(join(tmpdir(), 'shurikly-cli-'))
})

afterAll(async () => {
  await server.close()
  rmSync(reportDir, { recursive: true, force: true })
})

async function cli(args: string[], env: Record<string, string> = {}) {
  let stdout = ''
  let stderr = ''
  const code = await main(args, {
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
    cwd: ROOT,
    env,
    isTTY: false
  })
  return { code, stdout, stderr }
}

const base = () => ['run', FIXTURE, '--env', 'local', '--env-var', `baseUrl=${server.baseUrl}`]

describe('shurikly run (in process)', () => {
  it('passes with exit code 0 when every request and test passes', async () => {
    const { code, stdout, stderr } = await cli([...base(), '--env-var', `token=${TOKEN}`])
    expect(stderr).toBe('')
    expect(code).toBe(0)
    expect(stdout).toContain('shurikly run CLI Fixture  (environment: Local)')
    expect(stdout).toContain(`→ Users / Get user`)
    expect(stdout).toMatch(/GET http:\/\/127\.0\.0\.1:\d+\/users\/\d+ {2}200 OK/)
    expect(stdout).toContain('✓ sent the bearer token')
    expect(stdout).toContain('│ tests      │        6 │      0 │')
    expect(stdout).not.toContain('warning:')
  })

  it('reads a bare --env-var from the process environment', async () => {
    const { code } = await cli([...base(), '--env-var', 'token'], { token: TOKEN })
    expect(code).toBe(0)
  })

  it('exits 1 on a failed test, warns about the missing secret, and keeps going', async () => {
    const { code, stdout } = await cli(base())
    expect(code).toBe(1)
    expect(stdout).toContain(
      'warning: Secret variable "token" has no value; pass it with --env-var token=…'
    )
    expect(stdout).toContain('✗ sent the bearer token')
    expect(stdout).toContain('│ requests   │        3 │      1 │')
    expect(stdout).toContain('1 failure:')
  })

  it('exits 1 when a request cannot connect, and --bail stops there', async () => {
    const { code, stdout } = await cli([
      'run',
      FIXTURE,
      '--env',
      'local',
      '--env-var',
      'baseUrl=http://127.0.0.1:1',
      '--bail',
      '--timeout',
      '2000'
    ])
    expect(code).toBe(1)
    expect(stdout).toContain('no response')
    expect(stdout).toContain('Stopped at the first failure (--bail).')
    expect(stdout).toContain('│ requests   │        1 │      1 │')
  })

  it('runs one iteration per data row with row values as variables', async () => {
    const { code, stdout } = await cli([
      ...base(),
      '--env-var',
      `token=${TOKEN}`,
      '--folder',
      'users',
      '--data',
      'tests/fixtures/cli-collection/users.csv'
    ])
    expect(code).toBe(0)
    expect(stdout).toContain('Iteration 2/2')
    expect(stdout).not.toContain('→ Health')
    expect(stdout).toContain('│ iterations │        2 │      0 │')
    expect(stdout).toContain('│ requests   │        4 │      0 │')
  })

  it('writes JSON, JUnit and HTML reports without leaking the secret', async () => {
    const json = join(reportDir, 'r.json')
    const junit = join(reportDir, 'nested', 'r.xml')
    const html = join(reportDir, 'r.html')
    const { code, stdout } = await cli([
      ...base(),
      '--env-var',
      `token=${TOKEN}`,
      '--reporter',
      'json',
      '--reporter-json-export',
      json,
      '--reporter-junit-export',
      junit,
      '--reporter-html-export',
      html
    ])
    expect(code).toBe(0)
    // No cli reporter: nothing on stdout.
    expect(stdout).toBe('')
    const report = JSON.parse(readFileSync(json, 'utf8'))
    expect(report.stats).toEqual({
      iterations: { total: 1, failed: 0 },
      requests: { total: 3, failed: 0 },
      tests: { total: 6, failed: 0 }
    })
    expect(report.iterations[0].items.map((i: { name: string }) => i.name)).toEqual([
      'Health',
      'Create user',
      'Get user'
    ])
    expect(readFileSync(junit, 'utf8')).toContain(
      '<testsuite name="Users / Create user" tests="3" failures="0" errors="0"'
    )
    expect(readFileSync(html, 'utf8')).toContain('Passed</span>')
    for (const file of [json, junit, html]) expect(readFileSync(file, 'utf8')).not.toContain(TOKEN)
  })

  it.each([
    [['run'], /Missing the collection folder/],
    [['run', FIXTURE, '--iterations', 'x'], /whole number/],
    [['run', 'tests/fixtures/does-not-exist'], /Collection folder not found/],
    [['run', 'tests/fixtures'], /Could not open the collection/],
    [['run', FIXTURE, '--env', 'prod'], /No environment "prod".*Available: Local/],
    [['run', FIXTURE, '--folder', 'nope'], /No folder "nope".*Folders: Users/],
    [['run', FIXTURE, '--env-var', 'NOT_SET_ANYWHERE'], /not set in the environment/],
    [['run', FIXTURE, '--data', 'missing.csv'], /Could not read data file/],
    [['run', FIXTURE, '--ca', 'missing.pem'], /--ca: file not found/]
  ])('exits 2 for %j', async (args, message) => {
    const { code, stderr } = await cli(args)
    expect(code).toBe(2)
    expect(stderr).toMatch(message)
  })
})

describe('out/cli/shurikly.js', () => {
  // Inside node_modules so the bundle resolves its external dependencies like the real build.
  const outDir = join(ROOT, 'node_modules', '.cache', 'shurikly-cli-e2e')
  const bundle = join(outDir, 'shurikly.js')

  beforeAll(async () => {
    await build({
      configFile: join(ROOT, 'vite.cli.config.ts'),
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true }
    })
  }, 60_000)

  afterAll(() => rmSync(outDir, { recursive: true, force: true }))

  function spawnCli(
    args: string[],
    env: Record<string, string> = {}
  ): Promise<{ code: number | null; stdout: string }> {
    return new Promise((done, fail) => {
      const child = spawn(process.execPath, [bundle, ...args], {
        cwd: ROOT,
        env: { PATH: process.env.PATH ?? '', ...env }
      })
      let stdout = ''
      child.stdout.on('data', (chunk) => (stdout += chunk))
      child.on('error', fail)
      child.on('exit', (code) => done({ code, stdout }))
    })
  }

  it('runs the fixture headless and exits with the right code', async () => {
    expect(existsSync(bundle)).toBe(true)
    expect(readFileSync(bundle, 'utf8')).not.toMatch(/require\("electron"\)/)

    const pass = await spawnCli([...base(), '--env-var', 'token'], { token: TOKEN })
    expect(pass.stdout).toContain('│ tests      │        6 │      0 │')
    expect(pass.code).toBe(0)

    const fail = await spawnCli(base())
    expect(fail.code).toBe(1)

    const usage = await spawnCli(['run'])
    expect(usage.code).toBe(2)

    const version = await spawnCli(['--version'])
    expect(version.stdout.trim()).toBe(
      JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
    )
  }, 60_000)
})
