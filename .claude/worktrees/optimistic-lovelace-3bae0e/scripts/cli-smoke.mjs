/**
 * CI smoke test for the built command line: runs out/cli/shurikly.js against the fixture
 * collection and a local server, and checks the exit codes (0 when everything passes, 1 when a
 * test fails). Run after `npm run build`.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { startFixtureServer } from '../tests/fixtures/cli-server.mjs'

const BUNDLE = 'out/cli/shurikly.js'
const TOKEN = 'smoke-token'

if (!existsSync(BUNDLE)) {
  console.error(`${BUNDLE} not found; run npm run build first`)
  process.exit(1)
}

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BUNDLE, ...args], { stdio: 'inherit', env: { ...process.env, ...env } })
    child.on('error', reject)
    child.on('exit', (code) => resolve(code))
  })
}

const server = await startFixtureServer({ token: TOKEN })
let failed = false
try {
  const common = ['run', 'tests/fixtures/cli-collection', '--env', 'local', '--env-var', `baseUrl=${server.baseUrl}`]
  const pass = await run(
    [...common, '--env-var', 'token', '--reporter', 'cli,junit', '--reporter-junit-export', 'shurikly-reports/cli-smoke.xml'],
    { token: TOKEN }
  )
  console.log(`\npassing run exited with ${pass} (expected 0)\n`)
  // Without the token the "sent the bearer token" test fails.
  const fail = await run([...common, '--no-color'], { token: '' })
  console.log(`\nfailing run exited with ${fail} (expected 1)`)
  failed = pass !== 0 || fail !== 1
} finally {
  await server.close()
}
process.exit(failed ? 1 : 0)
