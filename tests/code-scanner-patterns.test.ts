import { describe, expect, it } from 'vitest'
import { ProjectAnalyzer } from '@shared/lib/code-scanner/analyzer'

function scan(files: Record<string, string>) {
  const analyzer = new ProjectAnalyzer(Object.keys(files))
  for (const [path, content] of Object.entries(files)) analyzer.addFile(path, content)
  return analyzer.finish()
}

const routes = (files: Record<string, string>) => scan(files).endpoints.map((e) => `${e.method} ${e.path}`)

describe('code scanner: patterns found in real projects', () => {
  it('reads a route table registered in a loop, under a prefix imported from another file', () => {
    const { endpoints, warnings } = scan({
      'src/app.ts': `import express from 'express'
        import { API_PREFIX, routes } from './routes'
        const app = express()
        const router = express.Router()
        for (const route of routes) router[route.method](route.path, route.handler)
        app.use(API_PREFIX, router)`,
      'src/routes.ts': `import { roleRoutes } from './roles'
        export const API_PREFIX = '/api/v1'
        export const routes = [...roleRoutes]`,
      'src/roles.ts': `const PUBLIC = { type: 'public' }
        const ROLES = '/roles'
        export const roleRoutes = [
          defineRoute({ method: 'get', path: '/roles', summary: 'List roles', access: PUBLIC, handler: list }),
          defineRoute({ method: 'delete', path: \`\${ROLES}/:id\`, access: { type: 'user' }, handler: remove })
        ]`
    })
    expect(endpoints.map((e) => [e.method, e.path, e.securityRequired])).toEqual([
      ['GET', '/api/v1/roles', false],
      ['DELETE', '/api/v1/roles/:id', true]
    ])
    expect(endpoints[0].summary).toBe('List roles')
    expect(warnings).toEqual([])
  })

  it('follows class-based API clients', () => {
    expect(
      routes({
        'src/api.js': `class Api {
          request(endpoint, options) {
            const separator = endpoint.includes('?') ? '&' : '?'
            return fetch(\`\${BASE}\${endpoint}\${separator}mode=live\`, options)
          }
          getPosts = () => this.request('/posts')
          addPost(data) { return this.request('/posts', { method: 'POST', body: data }) }
        }`
      })
    ).toEqual(['GET /posts', 'POST /posts'])
  })

  it('finds calls on a client built by a factory or passed in', () => {
    expect(
      routes({
        'src/appointments.ts': `export const load = (api: ApiClient) => api.get('/appointments')
          export const book = (client, root) => { client.request('/appointments', 'POST', { at: 1 }); client.request(\`\${root}/\${id}\`) }`
      })
    ).toEqual(['GET /appointments', 'POST /appointments'])
  })

  it('leaves a query-string helper out of the path', () => {
    expect(routes({ 'src/t.ts': 'export const list = (q) => fetch(`/tenants${qs(q)}`)' })).toEqual(['GET /tenants'])
  })

  it('leaves out calls a server makes to other services', () => {
    const { endpoints, warnings } = scan({
      'package.json': '{"dependencies":{"express":"5"}}',
      'src/app.js': `const app = require('express')()
        app.get('/health', (req, res) => res.send('ok'))`,
      'src/mail.js': `export const send = () => fetch(\`\${GRAPH}/v1.0/sendMail\`, { method: 'POST' })`
    })
    expect(endpoints.map((e) => e.path)).toEqual(['/health'])
    expect(warnings.map((w) => w.message).join()).toContain('Left out 1 call to other services')
  })

  it('gives an unprefixed call the prefix the other calls share when two routes end alike', () => {
    const result = scan({
      'server.js': `const app = require('express')()
        app.get('/api/users', h); app.get('/api/roles', h); app.get('/api/teams', h)
        app.get('/api/logs', h); app.get('/api/admin/logs', h)`,
      'src/web.js': `api.get('/users'); api.get('/roles'); api.get('/teams'); api.get('/logs')`
    })
    expect(result.endpoints.filter((e) => e.origin === 'frontend')).toEqual([])
  })
})
