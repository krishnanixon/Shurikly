import { describe, expect, it, vi } from 'vitest'
import type { CodeScanResult, DetectedEndpoint } from '@shared/types/code-scanner'
import { ProjectAnalyzer } from '@shared/lib/code-scanner/analyzer'
import { toRequestPath } from '@shared/lib/code-scanner/paths'
import { parseCollectionFiles } from '@shared/lib/collection-files/parse'
import { importOpenApi } from '@shared/lib/importers/openapi'
import { applyPathParams, extractPathParamKeys } from '../src/modules/api-studio/services/requestBuilder'
import { useCodeScannerStore } from '../src/modules/code-scanner/stores/codeScannerStore'
import { isSkippedDir } from '../electron/main/code-scanner/project-walker'

const openapi = (paths: object) => JSON.stringify({ openapi: '3.0.0', info: { title: 'T' }, paths })
const requestsOf = (text: string) => importOpenApi(text).collections[0].requests

describe('path parameters', () => {
  it('can be filled in whatever the source calls them', () => {
    expect(toRequestPath('/users/{user-id}')).toBe('/users/:user_id')
    expect(toRequestPath('/files/{name}.{ext}')).toBe('/files/{name}.{ext}')
    expect(toRequestPath('/flights/:from-:to')).toBe('/flights/{from}-{to}')
    expect(toRequestPath('/jobs/{id}:cancel')).toBe('/jobs/{id}:cancel')
    const [request] = requestsOf(openapi({ '/a/{user-id}/{name}.{ext}': { get: {} } }))
    const filled = request.pathParams!.map((p, i) => ({ ...p, value: `v${i}` }))
    expect(filled.map((p) => p.key)).toEqual(extractPathParamKeys(request.url).sort((a, b) => filled.findIndex((p) => p.key === a) - filled.findIndex((p) => p.key === b)))
    expect(applyPathParams(request.url, filled)).toBe('{{baseUrl}}/a/v0/v1.v2')
  })
})

describe('upload endpoints', () => {
  it('get form-data rows with file fields, from OpenAPI 3 and Swagger 2', () => {
    const [v3] = requestsOf(
      openapi({
        '/up': {
          post: {
            requestBody: {
              content: { 'multipart/form-data': { schema: { type: 'object', properties: { title: { type: 'string', example: 'Cat' }, file: { type: 'string', format: 'binary' } } } } }
            }
          }
        }
      })
    )
    const rows = (r: typeof v3) => r.body.formData?.map((f) => [f.key, f.type, f.value])
    expect(v3.body.type).toBe('form-data')
    expect(rows(v3)).toEqual([['title', 'text', 'Cat'], ['file', 'file', '']])
    const [v2] = requestsOf(
      JSON.stringify({
        swagger: '2.0', info: { title: 'T' },
        paths: { '/up': { post: { consumes: ['multipart/form-data'], parameters: [{ name: 'note', in: 'formData', type: 'string' }, { name: 'doc', in: 'formData', type: 'file' }] } } }
      })
    )
    expect(rows(v2)).toEqual([['note', 'text', ''], ['doc', 'file', '']])
  })
})

describe('Next.js routes', () => {
  it('finds destructured and re-exported handlers', () => {
    const files = {
      'package.json': '{"dependencies":{"next":"15"}}',
      'app/api/auth/route.ts': `import { handlers } from '@/auth'\nexport const { GET, POST } = handlers`,
      'app/api/users/[user-id]/route.ts': `export { GET } from './handler'`
    }
    const analyzer = new ProjectAnalyzer(Object.keys(files))
    for (const [path, content] of Object.entries(files)) analyzer.addFile(path, content)
    expect(analyzer.finish().endpoints.map((e) => `${e.method} ${e.path}`).sort()).toEqual([
      'GET /api/auth', 'GET /api/users/:user_id', 'POST /api/auth'
    ])
  })

  it('looks into route folders named like build output', () => {
    for (const path of ['app/api/vendor', 'src/build', 'pages/api/target']) expect(isSkippedDir(path)).toBe(false)
    for (const path of ['build', 'android/app/build', 'vendor', 'src/node_modules', 'src/x/dist']) expect(isSkippedDir(path)).toBe(true)
  })
})

describe('YAML from other people', () => {
  it('keeps dates and numbers as written, and accepts only text in auth', () => {
    const files = {
      'shurikly.collection.yaml': 'id: c\nname: C\nformatVersion: 1\n',
      'a.request.yaml': 'id: a\nurl: https://a.test\ntimeoutMs: 5000\nparams:\n  - key: since\n    value: 2024-01-01\n  - key: v\n    value: 1.10\n    enabled: false\nscan: {key: k, structure: s, extra: {x: 1}, sources: [{file: a.ts, line: 3}]}\n',
      'b.request.yaml': 'id: b\nurl: https://a.test\nauth:\n  type: bearer\n  bearerToken: {x: 1}\n'
    }
    const { collection, errors } = parseCollectionFiles(files)
    const [request] = collection!.requests
    expect(request.queryParams.map((p) => [p.value, p.enabled])).toEqual([['2024-01-01', true], ['1.10', false]])
    expect(request.timeoutMs).toBe(5000)
    expect(request.scan).toEqual({ key: 'k', structure: 's', sources: [{ file: 'a.ts', line: 3 }] })
    expect(errors).toEqual([{ path: 'b.request.yaml', message: '`auth.bearerToken` must be text' }])
  })
})

describe('re-scanning', () => {
  const endpoint = (patch: Partial<DetectedEndpoint> = {}): DetectedEndpoint =>
    ({ id: 'e', method: 'POST', path: '/users', parameters: [{ name: 'q', in: 'query', required: false }], requestBody: { required: true, contentTypes: ['application/json'], example: { name: '', age: 0, role: 'user' } }, responses: [], tags: [], sources: [], origin: 'code', framework: 'express', confidence: 'high', securityRequired: false, ...patch }) as unknown as DetectedEndpoint
  const result = (e: DetectedEndpoint, scanId: string) => ({ scanId, rootPath: '/p', endpoints: [e], stats: { truncated: false } }) as unknown as CodeScanResult

  it('keeps what the AI filled in, and scans again for changes made meanwhile', async () => {
    let onChanged: (root: string) => void = () => {}
    const finish: Array<() => void> = []
    const scan = vi.fn(({ scanId }: { scanId: string }) => new Promise((resolve) => finish.push(() => resolve({ success: true, data: result(endpoint(), scanId) }))))
    vi.stubGlobal('window', {
      electronAPI: {
        codeScanner: { scan, onProgress: () => () => {}, watch: async () => ({ success: true }), onChanged: (cb: typeof onChanged) => ((onChanged = cb), () => {}), cancel: vi.fn() }
      }
    })
    const filled = endpoint({
      parameters: [{ name: 'q', in: 'query', required: false, example: 'ada' }],
      requestBody: { required: true, contentTypes: ['application/json'], example: { name: 'Ada', age: 36, role: 'admin', gone: 1 } },
      aiEnriched: ['body', 'query']
    })
    useCodeScannerStore.setState({ status: 'done', rootPath: '/p', result: result(filled, 'old'), selected: { e: true } })
    await useCodeScannerStore.getState().setWatching(true)

    onChanged('/p')
    onChanged('/p')
    expect(scan).toHaveBeenCalledTimes(1)
    finish[0]()
    await vi.waitFor(() => expect(scan).toHaveBeenCalledTimes(2))
    finish[1]()
    await vi.waitFor(() => expect(useCodeScannerStore.getState().status).toBe('done'))
    expect(scan).toHaveBeenCalledTimes(2)

    const [kept] = useCodeScannerStore.getState().result!.endpoints
    expect(kept.requestBody!.example).toEqual({ name: 'Ada', age: 36, role: 'user' })
    expect(kept.parameters[0].example).toBe('ada')
    vi.unstubAllGlobals()
  })
})

it('names the scanned folder without its location', async () => {
  const { importScannedEndpoints } = await import('../src/modules/code-scanner/services/importScan')
  const { useApiStudioStore } = await import('../src/modules/api-studio/stores/apiStudioStore')
  importScannedEndpoints([], { name: 'Shop', baseUrl: 'http://x', rootPath: '/Users/ada/shop', createEnvironment: false })
  expect(useApiStudioStore.getState().collections.find((c) => c.name === 'Shop')!.description).toBe('Generated by Code Scanner from shop')
})
