import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAuth2TokenInput } from '@shared/types/api-studio'

vi.mock('electron', async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'shurikly-oauth-'))
  return {
    app: { getPath: () => dir },
    session: { defaultSession: { resolveProxy: async () => 'DIRECT' } },
    safeStorage: { isEncryptionAvailable: () => false },
    BrowserWindow: class {}
  }
})

const { networkSettingsService } = await import('../electron/main/network/network-settings.service')
const { oauth2Service } = await import('../electron/main/api-studio/oauth2.service')

describe('OAuth 2.0 token request', () => {
  let server: http.Server
  let port = 0
  let reply: { status: number; body: string }
  const seen: { target: string; body: string }[] = []

  beforeAll(async () => {
    // Plain HTTP proxying sends the full URL as the target, so one server plays both roles.
    server = http.createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        seen.push({ target: req.url ?? '', body })
        res.writeHead(reply.status, { 'Content-Type': 'application/json' }).end(reply.body)
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })
  beforeEach(() => {
    seen.length = 0
    reply = { status: 200, body: '{"access_token":"abc","refresh_token":"def","expires_in":60}' }
  })
  afterEach(() => vi.restoreAllMocks())

  const input = (tokenUrl: string): OAuth2TokenInput => ({
    tokenUrl,
    clientId: 'me',
    clientSecret: 's&cret=',
    grantType: 'client_credentials'
  })

  it('posts the form and reads the token', async () => {
    const token = await oauth2Service.exchangeToken(input(`http://127.0.0.1:${port}/token`))
    expect(token).toMatchObject({ accessToken: 'abc', refreshToken: 'def', expiresIn: 60 })
    expect(Object.fromEntries(new URLSearchParams(seen[0].body))).toEqual({
      grant_type: 'client_credentials',
      client_id: 'me',
      client_secret: 's&cret='
    })
  })

  it('refreshes a token without signing in again', async () => {
    await oauth2Service.exchangeToken({ ...input(`http://127.0.0.1:${port}/token`), grantType: 'refresh_token', refreshToken: 'def' })
    expect(Object.fromEntries(new URLSearchParams(seen[0].body))).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'def' })
  })

  it('goes through the configured proxy', async () => {
    const settings = structuredClone(networkSettingsService.get())
    settings.proxy = { ...settings.proxy, mode: 'manual', httpProxy: `http://127.0.0.1:${port}`, bypass: '' }
    vi.spyOn(networkSettingsService, 'get').mockReturnValue(settings)
    await oauth2Service.exchangeToken(input('http://auth.invalid/token'))
    expect(seen[0].target).toBe('http://auth.invalid/token')
  })

  it('reports the reason the server gives', async () => {
    reply = { status: 400, body: '{"error":"invalid_client","error_description":"Unknown client"}' }
    await expect(oauth2Service.exchangeToken(input(`http://127.0.0.1:${port}/token`))).rejects.toThrow('Unknown client')
  })
})
