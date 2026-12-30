/** @vitest-environment happy-dom */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiExecutionResult, KeyValuePair, RunApiTestsInput, RunPreRequestScriptInput } from '@shared/types/api-studio'
import { ScriptRunnerService } from '../electron/main/api-studio/script-runner.service'

const scripts = new ScriptRunnerService()
const ok = <T>(data?: T) => ({ success: true as const, data })

let status = 200
let brokenTestCall = false
let duringPreRequest: (() => void) | null = null

function response(): ApiExecutionResult {
  return {
    ok: status >= 200 && status < 400,
    status,
    statusText: '',
    headers: {},
    data: '{"token":"new-token"}',
    isBinary: false,
    contentType: 'application/json',
    timeMs: 1,
    sizeBytes: 2,
    ...(status === 0 ? { error: 'connect ECONNREFUSED' } : {})
  }
}

;(window as unknown as { electronAPI: unknown }).electronAPI = {
  workspace: {
    load: async () => ok({ payload: null, source: 'none', restored: false, encrypted: true }),
    save: async () => ok({ encrypted: true }),
    saveSync: () => ok({ encrypted: true })
  },
  apiStudio: {
    sendRequest: async () => ok(response()),
    runPreRequest: async (input: RunPreRequestScriptInput) => {
      const result = await scripts.runPreRequest(input)
      duringPreRequest?.()
      return ok(result)
    },
    runTests: async (input: RunApiTestsInput) =>
      brokenTestCall ? { success: false as const, error: 'Script worker crashed' } : ok(await scripts.runTests(input))
  }
}

const { useApiStudioStore } = await import('@/modules/api-studio/stores/apiStudioStore')
const { executeMcpTool } = await import('@/modules/api-studio/services/mcp/executeTool')
const { runRequestList } = await import('@/modules/api-studio/services/collectionRunner')
const { createEmptyRequest } = await import('@/modules/api-studio/services/requestBuilder')

const store = () => useApiStudioStore.getState()
const mcp = { redactSecrets: false, allowSourceCode: false } as Parameters<typeof executeMcpTool>[2]

function request(patch: { tests?: string; preRequestScript?: string } = {}) {
  return { ...createEmptyRequest(), id: 'r1', name: 'Login', url: 'https://api.test/login', ...patch }
}

const rows = (): KeyValuePair[] => [
  { id: 'prod', key: 'baseUrl', value: 'https://prod', enabled: true },
  { id: 'staging', key: 'baseUrl', value: 'https://staging', enabled: false },
  { id: 'note', key: 'note', value: 'old', enabled: true }
]

const saved = () => store().environments[0].variables.map((v) => `${v.key}=${v.value}${v.enabled ? '' : ' (off)'}`)

beforeAll(async () => {
  await vi.waitFor(() => expect(useApiStudioStore.persist.hasHydrated()).toBe(true))
})

beforeEach(() => {
  status = 200
  brokenTestCall = false
  duringPreRequest = null
  useApiStudioStore.setState({ collections: [], tabs: [], environments: [], activeEnvironmentId: null })
  const env = store().createEnvironment('Prod')
  store().updateEnvironmentVariables(env.id, rows())
  store().setActiveEnvironment(env.id)
})

function openRequest(patch: Parameters<typeof request>[0]): string {
  const collection = store().createCollection('API')
  useApiStudioStore.setState((state) => ({
    collections: state.collections.map((c) => (c.id === collection.id ? { ...c, requests: [request(patch)] } : c))
  }))
  store().openRequestTab(collection.id, 'r1')
  return store().tabs[0].id
}

describe('what scripts save to the environment', () => {
  it('keeps disabled rows and saves new keys from a pre-request script', async () => {
    const tabId = openRequest({ preRequestScript: "pm.environment.set('stamp', '42')" })
    await store().sendTabRequest(tabId)
    expect(saved()).toEqual(['baseUrl=https://prod', 'baseUrl=https://staging (off)', 'note=old', 'stamp=42'])
  })

  it('keeps an edit made while the script was running', async () => {
    const tabId = openRequest({ preRequestScript: "pm.environment.set('stamp', '42')" })
    duringPreRequest = () =>
      store().updateEnvironmentVariables(store().environments[0].id, [
        ...rows().map((v) => (v.id === 'note' ? { ...v, value: 'edited' } : v)),
        { id: 'mine', key: 'stamp', value: 'typed', enabled: true }
      ])
    await store().sendTabRequest(tabId)
    expect(saved()).toEqual(['baseUrl=https://prod', 'baseUrl=https://staging (off)', 'note=edited', 'stamp=42'])
  })

  it('does not save one-off MCP variables', async () => {
    openRequest({ preRequestScript: "pm.environment.set('stamp', '42')" })
    await executeMcpTool(
      'send_request',
      { collectionId: store().collections[0].id, requestId: 'r1', variables: { note: 'one-off', extra: 'x' } },
      mcp
    )
    expect(saved()).toEqual(['baseUrl=https://prod', 'baseUrl=https://staging (off)', 'note=old', 'stamp=42'])
  })

  it('gives MCP test scripts the environment, like the app does', async () => {
    openRequest({
      tests: "pm.test('env', function () { pm.expect(pm.environment.get('note')).to.equal('old') }); pm.environment.set('token', pm.response.json().token)"
    })
    const result = (await executeMcpTool('send_request', { collectionId: store().collections[0].id, requestId: 'r1' }, mcp)) as {
      testResults: unknown[]
    }
    expect(result.testResults).toEqual([{ name: 'env', passed: true }])
    expect(saved()).toContain('token=new-token')
  })
})

describe('collection runner verdicts', () => {
  const run = (patch: Parameters<typeof request>[0], stopOnFail = false) =>
    runRequestList([request(patch), request()], { delayMs: 0, stopOnFail, collectionName: 'API', scopeLabel: 'All' })
  const expects404 = "pm.test('is 404', function () { pm.expect(pm.response.code).to.equal(404) })"

  it('passes a 404 that its tests expect', async () => {
    status = 404
    const report = await run({ tests: expects404 })
    expect(report.results.map((r) => r.ok)).toEqual([true, false])
  })

  it('does not stop on an expected 404', async () => {
    status = 404
    expect((await run({ tests: expects404 }, true)).results).toHaveLength(2)
  })

  it('still fails a 4xx when the script makes no assertions', async () => {
    status = 404
    expect((await run({ tests: "console.log('hi')" })).results[0].ok).toBe(false)
  })

  it('fails when nothing was received, whatever the tests say', async () => {
    status = 0
    expect((await run({ tests: "pm.test('always', function () {})" })).results[0].ok).toBe(false)
  })

  it('fails when the test script could not run', async () => {
    brokenTestCall = true
    const report = await run({ tests: expects404 })
    expect(report.results[0].ok).toBe(false)
    expect(report.results[0].testResults).toEqual([{ name: 'Script execution', passed: false, error: 'Script worker crashed' }])
  })

  it('shows a test script that could not run in the request tab', async () => {
    const tabId = openRequest({ tests: expects404 })
    brokenTestCall = true
    await store().sendTabRequest(tabId)
    await vi.waitFor(() => expect(store().tabs[0].testResults).toMatchObject([{ passed: false, error: 'Script worker crashed' }]))
  })
})
