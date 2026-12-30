/** What actually reaches a server: raw request line, headers and body bytes. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import http from 'node:http'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'

const state = vi.hoisted(() => ({ userData: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
  session: { defaultSession: { resolveProxy: async () => 'DIRECT' } },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8')
  }
}))
state.userData = mkdtempSync(join(tmpdir(), 'shurikly-wire-'))

import { httpClientService } from '../electron/main/api-studio/http-client.service'
import { prepareRequest } from '../src/modules/api-studio/services/apiClient'
import { createEmptyRequest, splitUrlAndParams } from '../src/modules/api-studio/services/requestBuilder'
import { generateSnippet } from '../src/modules/api-studio/services/codeGenerator'
import { exportRequest } from '../src/modules/api-studio/services/requestExport'
import { applyMcpRequestPatch } from '../src/modules/api-studio/services/mcp/requestFields'
import type { ApiRequest, KeyValuePair } from '../shared/types/api-studio'

interface Seen {
  method: string
  url: string
  headers: http.IncomingHttpHeaders
  body: string
}
let seen: Seen[] = []
let origin = ''
const server = http.createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on('data', (chunk: Buffer) => chunks.push(chunk))
  req.on('end', () => {
    seen.push({ method: req.method!, url: req.url!, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') })
    if (req.url!.startsWith('/digest') && !req.headers.authorization) {
      res.writeHead(401, { 'WWW-Authenticate': 'Digest realm="r", nonce="n", qop="auth"' })
    }
    res.end('ok')
  })
})

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())

const row = (key: string, value: string, enabled = true): KeyValuePair => ({ id: `${key}-${value}`, key, value, enabled })

async function send(patch: Partial<ApiRequest>, variables: Record<string, string> = {}): Promise<Seen> {
  seen = []
  const result = await httpClientService.execute(prepareRequest({ ...createEmptyRequest(), ...patch }, { variables }))
  expect(result.error).toBeUndefined()
  return seen.at(-1)!
}

describe('request bodies', () => {
  const json = (content: string, patch: Partial<ApiRequest> = {}) =>
    send({ method: 'POST', url: `${origin}/x`, body: { type: 'json', content }, ...patch })

  it.each([
    ['large integers', '{"id":12345678901234567890}'],
    ['duplicate keys', '{"a":1,"a":2}'],
    ['number spelling and whitespace', '{\n  "price": 1.10\n}\n'],
    ['text that is not valid JSON', '{"a": oops}']
  ])('sends JSON exactly as typed: %s', async (_name, content) => {
    const got = await json(content)
    expect(got.body).toBe(content)
    expect(got.headers['content-type']).toBe('application/json')
  })

  it('sends nothing for an empty JSON body', async () => {
    const got = await json('  ')
    expect(got.body).toBe('')
    expect(got.headers['content-type']).toBeUndefined()
  })

  it('keeps a Content-Type the user set on an empty body', async () => {
    const got = await json('', { headers: [row('Content-Type', 'application/vnd.api+json')] })
    expect(got.headers['content-type']).toBe('application/vnd.api+json')
  })

  it('sends a body with GET', async () => {
    const got = await json('{"query":{"match_all":{}}}', { method: 'GET' })
    expect(got).toMatchObject({ method: 'GET', body: '{"query":{"match_all":{}}}' })
  })

  it('says so when a fetch snippet has to leave out a GET body', () => {
    const request = { ...createEmptyRequest(), url: origin, body: { type: 'json' as const, content: '{"a":1}' } }
    expect(generateSnippet(request, 'javascript')).toContain('fetch cannot send a body with GET')
    expect(generateSnippet(request, 'javascript')).not.toContain('body:')
    expect(generateSnippet(request, 'curl')).toContain(`--data '{"a":1}'`)
  })
})

describe('query strings', () => {
  it('splits typed URLs without losing characters', () => {
    const pairs = (url: string) => splitUrlAndParams(url).params.map((p) => [p.key, p.value])
    expect(pairs('/x?sig=abc==&q=a+b%20c')).toEqual([['sig', 'abc=='], ['q', 'a b c']])
    expect(pairs('/x?discount=50%')).toEqual([['discount', '50%']])
    expect(pairs('/x?tag=a&tag=b')).toEqual([['tag', 'a'], ['tag', 'b']])
  })

  it('sends repeated keys, and leaves out disabled rows', async () => {
    const got = await send({ url: `${origin}/x`, queryParams: [row('tag', 'a'), row('tag', 'b & c'), row('off', '1', false)] })
    expect(got.url).toBe('/x?tag=a&tag=b%20%26%20c')
  })

  it('keeps a query that comes from the URL or a variable, exactly as written', async () => {
    const got = await send({ url: '{{baseUrl}}', queryParams: [row('page', '2')] }, { baseUrl: `${origin}/x?sig=a%2Fb==&flag` })
    expect(got.url).toBe('/x?sig=a%2Fb==&flag&page=2')
  })

  it('does not send a key twice when the URL repeats the Params table', async () => {
    const got = await send({ url: `${origin}/x?a=1&b=1`, queryParams: [row('a', '1'), row('b', '1', false)] })
    expect(got.url).toBe('/x?a=1')
  })

  it('lets an API key in the query replace a row of the same name', async () => {
    const got = await send({
      url: `${origin}/x`,
      queryParams: [row('key', 'old'), row('page', '2')],
      auth: { type: 'apiKey', apiKeyName: 'key', apiKeyValue: 'new', apiKeyLocation: 'query' }
    })
    expect(got.url).toBe('/x?page=2&key=new')
  })

  it('exports the same query it sends', () => {
    const request = { ...createEmptyRequest(), url: `${origin}/x?sig=a==`, queryParams: [row('tag', 'a'), row('tag', 'b')] }
    expect(generateSnippet(request, 'curl')).toContain(`${origin}/x?sig=a==&tag=a&tag=b`)
    const har = JSON.parse(exportRequest(request, 'har')) as { log: { entries: { request: { queryString: unknown } }[] } }
    expect(har.log.entries[0]!.request.queryString).toEqual([
      { name: 'sig', value: 'a==' },
      { name: 'tag', value: 'a' },
      { name: 'tag', value: 'b' }
    ])
  })

  it('keeps repeated keys in a URL set through MCP', () => {
    const next = applyMcpRequestPatch(createEmptyRequest(), { url: `${origin}/x?tag=a&tag=b` })
    expect(next.queryParams.filter((p) => p.key).map((p) => p.value)).toEqual(['a', 'b'])
  })
})

describe('signed requests cover the query', () => {
  const queryParams = [row('tag', 'b'), row('tag', 'a')]

  it('Digest', async () => {
    const got = await send({ url: `${origin}/digest`, queryParams, auth: { type: 'digest', digestUsername: 'u', digestPassword: 'p' } })
    expect(got.url).toBe('/digest?tag=b&tag=a')
    expect(got.headers.authorization).toContain('uri="/digest?tag=b&tag=a"')
  })

  it('Hawk', async () => {
    const got = await send({ url: `${origin}/hawk`, queryParams, auth: { type: 'hawk', hawkId: 'id', hawkKey: 'key', hawkNonce: 'nonce' } })
    const field = (name: string) => new RegExp(`${name}="([^"]*)"`).exec(got.headers.authorization!)![1]
    const { hostname, port } = new URL(origin)
    const normalized = `hawk.1.header\n${field('ts')}\nnonce\nGET\n${got.url}\n${hostname}\n${port}\n\n\n`
    expect(field('mac')).toBe(createHmac('sha256', 'key').update(normalized).digest('base64'))
  })

  it('OAuth 1.0, with repeated keys', async () => {
    const got = await send({
      url: `${origin}/oauth`,
      queryParams,
      auth: { type: 'oauth1', oauth1ConsumerKey: 'ck', oauth1ConsumerSecret: 'cs' }
    })
    const field = (name: string) => decodeURIComponent(new RegExp(`${name}="([^"]*)"`).exec(got.headers.authorization!)![1]!)
    const enc = encodeURIComponent
    const names = ['oauth_consumer_key', 'oauth_nonce', 'oauth_signature_method', 'oauth_timestamp', 'oauth_version']
    const params = [...names.map((n) => `${n}=${enc(field(n))}`), 'tag=a', 'tag=b'].join('&')
    const base = `GET&${enc(`${origin}/oauth`)}&${enc(params)}`
    expect(field('oauth_signature')).toBe(createHmac('sha1', 'cs&').update(base).digest('base64'))
  })

  it('AWS signs the exact body bytes', async () => {
    const content = '{ "id": 12345678901234567890 }'
    const got = await send({
      method: 'POST',
      url: `${origin}/aws`,
      queryParams,
      body: { type: 'json', content },
      auth: { type: 'aws', awsAccessKey: 'AK', awsSecretKey: 'SK' }
    })
    expect(got.body).toBe(content)
    expect(got.headers['x-amz-content-sha256']).toBe(createHash('sha256').update(content).digest('hex'))
  })
})
