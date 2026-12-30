import { describe, expect, it } from 'vitest'
import type { ApiCollection, ApiRequest } from '@shared/types/api-studio'
import { parseOpenApiDocument } from '@shared/lib/ai-engineer/openapi-import'
import { importCollectionJson, importFromText } from '@/modules/api-studio/services/collectionImport'
import { exportToPostmanCollection, importPostmanCollection } from '@/modules/api-studio/services/postman'
import { buildOpenApi } from '@/modules/api-studio/services/openapi'
import { createEmptyRequest, urlEncodedRows } from '@/modules/api-studio/services/requestBuilder'

const pair = (key: string, value: string, enabled = true) => ({ id: key, key, value, enabled })

function request(name: string, url: string, patch: Partial<ApiRequest> = {}): ApiRequest {
  return { ...createEmptyRequest(name), id: name, url, ...patch }
}

function collection(requests: ApiRequest[], patch: Partial<ApiCollection> = {}): ApiCollection {
  return { id: 'c', name: 'API', description: '', folders: [], requests, createdAt: '2026-01-01', updatedAt: '2026-01-01', ...patch }
}

describe('Shurikly backup import', () => {
  it('gives every import its own ids and keeps the folder tree', () => {
    const source = collection([request('r1', 'https://a.test', { folderId: 'f2' })], {
      folders: [{ id: 'f1', name: 'Outer' }, { id: 'f2', name: 'Inner', parentId: 'f1' }],
      folder: { path: '/repo/api' } as ApiCollection['folder']
    })
    const text = JSON.stringify(source)
    const copies = [importFromText(text).collections[0], importCollectionJson(text).collection]
    const ids = [source, ...copies].flatMap((c) => [c.id, ...c.folders.map((f) => f.id), ...c.requests.map((r) => r.id)])
    expect(new Set(ids).size).toBe(ids.length)
    for (const copy of copies) {
      expect(copy.name).toBe('API')
      expect(copy.folder).toBeUndefined()
      expect(copy.folders[1].parentId).toBe(copy.folders[0].id)
      expect(copy.requests[0].folderId).toBe(copy.folders[1].id)
    }
  })
})

describe('Postman import', () => {
  const load = (item: unknown[], extra = {}) => importPostmanCollection(JSON.stringify({ info: { name: 'P' }, item, ...extra }))

  it('reads query strings that are not valid percent-encoding', () => {
    const { collection: c } = load([{ name: 'a', request: { url: 'https://a.test/x?q=100%&sig=ab==' } }])
    expect(c.requests[0].queryParams.map((p) => [p.key, p.value])).toEqual([['q', '100%'], ['sig', 'ab==']])
  })

  it('keeps text scripts, descriptions, empty folders and flags without a value', () => {
    const { collection: c } = load([
      { name: 'Empty', item: [] },
      {
        name: 'a',
        event: [{ listen: 'test', script: { exec: 'pm.test()' } }],
        request: { description: { content: 'Gets it' }, url: { raw: 'https://a.test?flag', query: [{ key: 'flag', value: null }] } }
      }
    ])
    expect(c.folders.map((f) => f.name)).toEqual(['Empty'])
    expect(c.requests[0]).toMatchObject({ tests: 'pm.test()', description: 'Gets it' })
    expect(c.requests[0].queryParams[0]).toMatchObject({ key: 'flag', value: '' })
  })

  it('says what it could not import', () => {
    const { collection: c, warnings } = load([
      { name: 'form', request: { url: 'https://a.test', body: { mode: 'urlencoded', urlencoded: [{ key: 'a', value: '1' }, { key: 'b', value: '2', disabled: true }] } } },
      { name: 'upload', request: { url: 'https://a.test', auth: { type: 'ntlm' }, body: { mode: 'file', file: { src: '/tmp/cat.png' } } } }
    ])
    expect(c.requests[0].body.content).toBe('a=1')
    expect(urlEncodedRows(c.requests[0].body).map((r) => [r.key, r.enabled])).toEqual([['a', true], ['b', false]])
    expect(c.requests[1].body).toMatchObject({ type: 'binary', binary: { fileName: 'cat.png' } })
    expect(warnings).toEqual([
      '"upload": ntlm auth is not supported and was left out',
      '"upload": choose the body file again (cat.png)'
    ])
  })
})

describe('Postman export', () => {
  it('keeps inherited headers, whole form values and binary bodies', () => {
    const source = collection(
      [
        request('form', 'https://a.test', {
          folderId: 'f',
          headers: [pair('X-Team', 'mine')],
          body: { type: 'x-www-form-urlencoded', content: 'sig=ab==\nq=1' }
        }),
        request('upload', 'https://a.test', {
          body: { type: 'binary', content: '', binary: { id: 'b', key: '', value: '', enabled: true, type: 'file', fileName: 'cat.png' } }
        })
      ],
      { headers: [pair('X-Org', 'acme'), pair('X-Team', 'core')], folders: [{ id: 'f', name: 'F', headers: [pair('X-Folder', '1')] }] }
    )
    const back = importPostmanCollection(exportToPostmanCollection(source)).collection
    const form = back.requests.find((r) => r.name === 'form')!
    expect(form.headers.map((h) => `${h.key}=${h.value}`)).toEqual(['X-Org=acme', 'X-Team=mine', 'X-Folder=1'])
    expect(form.body.content).toBe('sig=ab==\nq=1')
    expect(back.requests.find((r) => r.name === 'upload')!.body).toMatchObject({ type: 'binary', binary: { fileName: 'cat.png' } })
  })
})

describe('OpenAPI export', () => {
  const build = (...requests: ApiRequest[]) => {
    const { text, warnings } = buildOpenApi(collection(requests))
    return { doc: JSON.parse(text), text, warnings }
  }

  it('writes templated URLs as path templates with declared parameters', () => {
    const { doc } = build(
      request('one', '{{baseUrl}}/users/{id}', { pathParams: [pair('id', '42')] }),
      request('two', '{{baseUrl}}/teams/:team/{{version}}'),
      request('three', 'https://other.test/ping')
    )
    expect(Object.keys(doc.paths)).toEqual(['/users/{id}', '/teams/{team}/{version}', '/ping'])
    expect(doc.paths['/users/{id}'].get.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, example: '42' }
    ])
    expect(doc.paths['/teams/{team}/{version}'].get.parameters.map((p: { name: string }) => p.name)).toEqual(['team', 'version'])
    expect(doc.servers).toEqual([{ url: '{baseUrl}', variables: { baseUrl: { default: 'https://api.example.com' } } }])
    expect(doc.paths['/ping'].get.servers).toEqual([{ url: 'https://other.test' }])
  })

  it('handles plain and scheme-less URLs', () => {
    const { doc } = build(request('a', 'api.test:8080/v1/users?page=1#top'), request('b', 'https://api.test:8080'))
    expect(Object.keys(doc.paths)).toEqual(['/v1/users', '/'])
    expect(doc.servers).toEqual([{ url: 'https://api.test:8080' }])
    expect(doc.paths['/v1/users'].get.parameters[0].name).toBe('page')
  })

  it('lists form fields', () => {
    const { doc } = build(
      request('upload', 'https://a.test/files', {
        method: 'POST',
        body: {
          type: 'form-data',
          content: '',
          formData: [
            { id: '1', key: 'title', value: 'Cat', enabled: true, type: 'text' },
            { id: '2', key: 'file', value: '', enabled: true, type: 'file' }
          ]
        }
      }),
      request('login', 'https://a.test/login', { method: 'POST', body: { type: 'x-www-form-urlencoded', content: 'user=ada' } })
    )
    expect(doc.paths['/files'].post.requestBody.content['multipart/form-data'].schema.properties).toEqual({
      title: { type: 'string', example: 'Cat' },
      file: { type: 'string', format: 'binary' }
    })
    expect(doc.paths['/login'].post.requestBody.content['application/x-www-form-urlencoded'].schema.properties).toEqual({
      user: { type: 'string', example: 'ada' }
    })
  })

  it('keeps the first of two requests on one method and path, and says so', () => {
    const { doc, warnings } = build(request('all', 'https://a.test/users'), request('admins', 'https://a.test/users?role=admin'))
    expect(doc.paths['/users'].get.summary).toBe('all')
    expect(warnings).toEqual(['"admins" was left out: OpenAPI allows one GET /users, used by "all"'])
  })

  it('can be read back', () => {
    const { text } = build(request('one', '{{baseUrl}}/users/{id}'))
    expect(parseOpenApiDocument(text)).toMatchObject({ baseUrl: 'https://api.example.com', endpoints: [{ path: '/users/{id}' }] })
  })
})
