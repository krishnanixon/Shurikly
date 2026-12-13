/**
 * Tiny API for the command-line runner fixture (tests/fixtures/cli-collection).
 * Used by tests/cli-e2e.test.ts and scripts/cli-smoke.mjs.
 */
import http from 'node:http'

export function startFixtureServer({ token = 'fixture-token' } = {}) {
  const users = new Map()
  let nextId = 1
  const server = http.createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (req.method === 'GET' && url.pathname === '/health') return send(200, { status: 'ok' })
    if (req.method === 'POST' && url.pathname === '/users') {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        let body = {}
        try {
          body = JSON.parse(raw || '{}')
        } catch {
          return send(400, { error: 'invalid json' })
        }
        const user = { id: nextId++, name: body.name }
        users.set(String(user.id), user)
        send(201, user)
      })
      return
    }
    const match = /^\/users\/([^/]+)$/.exec(url.pathname)
    if (req.method === 'GET' && match) {
      const user = users.get(match[1])
      if (!user) return send(404, { error: 'not found' })
      return send(200, { ...user, authorized: req.headers.authorization === `Bearer ${token}` })
    }
    send(404, { error: 'not found' })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        port,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done()))
      })
    })
  })
}
