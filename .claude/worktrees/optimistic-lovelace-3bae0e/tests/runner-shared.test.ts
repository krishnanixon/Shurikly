import { describe, expect, it } from 'vitest'
import { runRequests, type RunnerEngine } from '@shared/lib/runner/run'
import type {
  ApiCollection,
  ApiExecutionResult,
  ApiRequest,
  ResolvedHttpRequest
} from '@shared/types/api-studio'

function request(id: string, patch: Partial<ApiRequest> = {}): ApiRequest {
  return {
    id,
    name: id,
    method: 'GET',
    url: `https://api.test/${id}`,
    headers: [],
    queryParams: [],
    body: { type: 'none', content: '' },
    auth: { type: 'inherit' },
    tests: '',
    preRequestScript: '',
    requestType: 'http',
    folderId: null,
    updatedAt: '',
    ...patch
  } as ApiRequest
}

function response(status: number): ApiExecutionResult {
  return {
    ok: status < 400,
    status,
    statusText: '',
    headers: {},
    data: '',
    isBinary: false,
    contentType: '',
    timeMs: 1,
    sizeBytes: 0
  }
}

function fakeEngine(statuses: Record<string, number> = {}) {
  const sent: ResolvedHttpRequest[] = []
  const engine: RunnerEngine = {
    async execute(resolved) {
      sent.push(resolved)
      return response(statuses[resolved.url] ?? 200)
    },
    async runPreRequest(input) {
      if (input.script === 'fail') return { variables: input.variables, error: 'boom' }
      return { variables: { ...input.variables, fromPre: 'p' } }
    },
    async runTests(input) {
      return {
        results: [{ name: 'ok', passed: input.response.status === 200 }],
        variables: { ...input.variables, saved: `${input.request.id}-saved` },
        logs: [{ level: 'log', message: `tested ${input.request.id}` }]
      }
    }
  }
  return { engine, sent }
}

const collection = {
  id: 'c',
  name: 'C',
  description: '',
  folders: [],
  requests: [],
  auth: { type: 'bearer', bearerToken: '{{token}}' },
  headers: [{ id: 'h', key: 'X-Coll', value: '1', enabled: true }],
  createdAt: '',
  updatedAt: ''
} as ApiCollection

describe('shared runner loop', () => {
  it('applies inheritance and variables, and carries script variables forward', async () => {
    const { engine, sent } = fakeEngine()
    const items: string[] = []
    const { report, variables } = await runRequests(
      [
        request('a', { tests: 'x' }),
        request('b', { url: 'https://api.test/{{saved}}', preRequestScript: 'pre' })
      ],
      {
        engine,
        collectionName: 'C',
        scopeLabel: 'all',
        delayMs: 0,
        stopOnFail: false,
        collection,
        variables: { token: 't' },
        timeoutMs: 1234,
        onItem: (event) =>
          items.push(`${event.request.id}:${event.logs.map((l) => l.message).join(',')}`)
      }
    )
    expect(report).toMatchObject({ total: 2, passed: 2, failed: 0, stoppedEarly: false })
    expect(sent[0].headers).toMatchObject({ 'X-Coll': '1', Authorization: 'Bearer t' })
    expect(sent[0].timeoutMs).toBe(1234)
    expect(sent[1].url).toBe('https://api.test/a-saved')
    expect(variables).toEqual({ token: 't', saved: 'a-saved', fromPre: 'p' })
    expect(items).toEqual(['a:tested a', 'b:'])
  })

  it('counts failed tests, HTTP errors and pre-request errors, and stops on failure when asked', async () => {
    const { engine } = fakeEngine({ 'https://api.test/b': 500 })
    const all = await runRequests(
      [request('a', { preRequestScript: 'fail' }), request('b'), request('c', { url: ' ' })],
      {
        engine,
        collectionName: 'C',
        scopeLabel: 'all',
        delayMs: 0,
        stopOnFail: false
      }
    )
    expect(all.report.results.map((r) => [r.requestId, r.ok, r.error])).toEqual([
      ['a', false, 'boom'],
      ['b', false, undefined],
      ['c', false, 'Missing URL']
    ])

    const stopped = await runRequests([request('a', { preRequestScript: 'fail' }), request('b')], {
      engine,
      collectionName: 'C',
      scopeLabel: 'all',
      delayMs: 0,
      stopOnFail: true
    })
    expect(stopped.report).toMatchObject({ total: 2, failed: 1, stoppedEarly: true })
    expect(stopped.report.results).toHaveLength(1)
  })
})
