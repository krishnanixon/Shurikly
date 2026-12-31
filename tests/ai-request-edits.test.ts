import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiCollection, ApiRequest, GeneratedApiRequestResult, ResolvedHttpRequest } from '@shared/types/api-studio'
import { DEFAULT_AI_ENGINEER_CONFIG, type ApiSpec, type AiGeneratedTest } from '@shared/types/ai-engineer'
import { generateBaselineTests } from '@shared/lib/ai-engineer/baseline-tests'
import { parseOpenApiDocument } from '@shared/lib/ai-engineer/openapi-import'
import { buildApiSpecFromCollection } from '@shared/lib/ai-engineer/collection-spec'
import { applyGeneratedRequest } from '@/modules/api-studio/services/aiApply'
import { createEmptyRequest } from '@/modules/api-studio/services/requestBuilder'
import { runAiTestSuite } from '@/modules/ai-engineer/services/aiTestRunner'

const chat = vi.hoisted(() => vi.fn())
vi.mock('../electron/main/ai', () => ({ aiRouter: { chat } }))
vi.mock('../electron/main/infra/workspace-store', () => ({ workspaceStore: { load: () => ({ payload: null }) } }))
vi.mock('../electron/main/infra/logger.service', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const pair = (key: string, value: string, enabled = true) => ({ id: key + value, key, value, enabled })
const shown = (pairs: { key: string; value: string; enabled: boolean }[]) =>
  pairs.filter((p) => p.key).map((p) => `${p.enabled ? '' : '#'}${p.key}=${p.value}`)

function current(patch: Partial<ApiRequest> = {}): ApiRequest {
  return { ...createEmptyRequest(), id: 'r', name: 'Save', method: 'POST', url: 'https://api.test/users/:id', ...patch }
}

function reply(patch: Partial<GeneratedApiRequestResult['request']> = {}): GeneratedApiRequestResult {
  return {
    request: {
      name: 'Save',
      method: 'PUT',
      url: 'https://api.test/users/:id',
      headers: [],
      queryParams: [],
      body: { type: 'none', content: '' },
      auth: { type: 'none' },
      ...patch
    }
  }
}

describe('AI edits to an existing request', () => {
  it('keep real tokens, disabled rows and path values', () => {
    const request = current({
      auth: { type: 'bearer', bearerToken: 'real' },
      headers: [pair('X-Api-Key', 'k1'), pair('Cookie', 'sid=1'), pair('X-Debug', '1', false), pair('Accept', 'text/html')],
      pathParams: [pair('id', '42')]
    })
    const patch = applyGeneratedRequest(
      reply({
        auth: { type: 'bearer', bearerToken: 'YOUR_TOKEN' },
        headers: [{ key: 'x-api-key', value: '[REDACTED]' }, { key: 'Accept', value: 'application/json' }]
      }),
      { current: request }
    )
    expect(patch.method).toBe('PUT')
    expect(patch.auth).toEqual({ type: 'bearer', bearerToken: 'real' })
    expect(shown(patch.headers!)).toEqual(['x-api-key=k1', 'Accept=application/json', 'Cookie=sid=1', '#X-Debug=1'])
    expect(patch.pathParams).toMatchObject([{ key: 'id', value: '42' }])
  })

  it('keep auth the model cannot describe', () => {
    for (const auth of [{ type: 'inherit' }, { type: 'oauth2', oauth2AccessToken: 'real' }] as ApiRequest['auth'][]) {
      expect(applyGeneratedRequest(reply({ auth: { type: 'bearer', bearerToken: '<token>' } }), { current: current({ auth }) }).auth).toEqual(auth)
      expect(applyGeneratedRequest(reply(), { current: current({ auth }) }).auth).toEqual(auth)
    }
  })

  it('do not replace a user name the model was never shown', () => {
    const auth = { type: 'basic', basicUsername: 'ada', basicPassword: 'real' } as const
    const patch = applyGeneratedRequest(reply({ auth: { type: 'basic', basicUsername: 'user', basicPassword: 'password123' } }), {
      current: current({ auth })
    })
    expect(patch.auth).toEqual(auth)
  })

  it('accept a variable that exists, and a token the user typed in the prompt', () => {
    const request = current({ auth: { type: 'bearer', bearerToken: 'real' } })
    const withToken = (bearerToken: string) => reply({ auth: { type: 'bearer', bearerToken } })
    expect(applyGeneratedRequest(withToken('{{token}}'), { current: request }).auth?.bearerToken).toBe('real')
    expect(applyGeneratedRequest(withToken('{{token}}'), { current: request, knownVariables: ['token'] }).auth?.bearerToken).toBe('{{token}}')
    expect(applyGeneratedRequest(withToken('abc'), { current: request, fromPrompt: true }).auth?.bearerToken).toBe('abc')
  })

  it('put hidden body values back', () => {
    const body = (value: unknown) => ({ type: 'json' as const, content: JSON.stringify(value) })
    const request = current({ body: body({ user: 'ada', password: 'real', items: [{ token: 't1' }] }) })
    const patch = applyGeneratedRequest(reply({ body: body({ user: 'bob', password: 'YOUR_PASSWORD', items: [{ token: '[REDACTED]' }], age: 3 }) }), {
      current: request
    })
    expect(JSON.parse(patch.body!.content)).toEqual({ user: 'bob', password: 'real', items: [{ token: 't1' }], age: 3 })
  })

  it('keep a form body, which the model never sees', () => {
    const body = { type: 'form-data' as const, content: '', formData: [{ id: 'f', key: 'file', value: '', type: 'file' as const, enabled: true }] }
    expect(applyGeneratedRequest(reply(), { current: current({ body }) }).body).toEqual(body)
  })

  it('reject an empty reply', async () => {
    const { apiStudioAIService } = await import('../electron/main/api-studio/api-studio-ai.service')
    chat.mockResolvedValue({ text: '' })
    await expect(apiStudioAIService.fixRequest({ request: current() })).rejects.toThrow('did not contain a request')
  })
})

describe('AI Engineer baseline tests', () => {
  const spec = (operation: object, path = '/users', method = 'get'): ApiSpec =>
    parseOpenApiDocument(JSON.stringify({ openapi: '3.0.0', servers: [{ url: 'https://api.test' }], paths: { [path]: { [method]: operation } } }))
  const expected = (s: ApiSpec) => generateBaselineTests('a', s)[0].expectedStatus
  const responses = { '200': {}, '404': {}, '500': {} }

  it('expect success even when a 4xx is documented', () => {
    expect(expected(spec({ responses }))).toEqual([200, 201, 202, 204])
  })

  it('accept a documented rejection when required values are left out', () => {
    expect(expected(spec({ responses }, '/users/{id}'))).toContain(404)
    expect(expected(spec({ responses: { '201': {}, '422': {} }, requestBody: { required: true, content: {} } }, '/users', 'post'))).toContain(422)
    expect(expected(spec({ responses }, '/{{version}}/users'))).not.toContain(404)
  })

  it('accept a refusal from a protected endpoint only when no credentials can be sent', () => {
    const protectedSpec = spec({ responses, security: [{ bearer: [] }] })
    expect(expected(protectedSpec)).toContain(401)
    expect(expected({ ...protectedSpec, source: 'collection' })).not.toContain(401)
  })
})

describe('running AI Engineer tests', () => {
  const sent: ResolvedHttpRequest[] = []

  beforeEach(() => {
    sent.length = 0
    vi.stubGlobal('window', {
      electronAPI: {
        apiStudio: {
          sendRequest: async (request: ResolvedHttpRequest) => {
            sent.push(request)
            const response = { ok: true, status: 200, statusText: '', headers: {}, data: '', isBinary: false, contentType: '', timeMs: 1, sizeBytes: 0 }
            return { success: true, data: response }
          }
        }
      }
    })
  })

  const collection = {
    id: 'c',
    name: 'API',
    auth: { type: 'none' },
    headers: [pair('Authorization', 'Bearer from-collection'), pair('X-Team', 'core')],
    folders: [],
    requests: [
      current({ method: 'GET', auth: { type: 'bearer', bearerToken: 'own' }, pathParams: [pair('id', '42')] })
    ]
  } as unknown as ApiCollection

  const run = (tests: AiGeneratedTest[]) =>
    runAiTestSuite({ suiteId: 's', analysisId: 'a', name: 'n', tests, config: DEFAULT_AI_ENGINEER_CONFIG, approvedMutations: true, collection })

  it('use the request credentials for "reachable" and none for "missing auth"', async () => {
    await run(generateBaselineTests('a', buildApiSpecFromCollection(collection)))
    expect(sent).toHaveLength(2)
    expect(sent[0].url).toBe('https://api.test/users/42')
    expect(sent[0].headers.Authorization).toBe('Bearer own')
    expect(sent[1].headers).toEqual({ 'X-Team': 'core' })
  })

  it('never send a request\'s own auth with an AI-written test', async () => {
    const [baseline] = generateBaselineTests('a', buildApiSpecFromCollection(collection))
    await run([{ ...baseline, aiGenerated: true, url: 'https://other.test/' }])
    expect(JSON.stringify(sent[0])).not.toContain('own')
  })

  it('send query parameters', async () => {
    const [baseline] = generateBaselineTests('a', buildApiSpecFromCollection(collection))
    await run([{ ...baseline, aiGenerated: true, url: 'https://api.test/users?page=2&limit=5', query: { limit: '-1' } }])
    const inUrl = Object.fromEntries(new URL(sent[0].url).searchParams)
    expect({ ...inUrl, ...sent[0].params }).toEqual({ page: '2', limit: '-1' })
  })
})
