import { describe, it, expect, vi } from 'vitest'
import type { MockServer } from '@shared/types/mock-server'

const saved: MockServer[] = []

vi.mock('../electron/main/repositories/mock-server.repository', () => ({
  mockServerRepository: {
    list: () => saved,
    create: (server: MockServer) => {
      saved.push(server)
      return server
    }
  }
}))
vi.mock('../electron/main/infra/logger.service', () => ({ logger: { error: vi.fn() } }))

const { mockServerManager } = await import('../electron/main/mock-server/mock-server-manager')

describe('mock server ports', () => {
  it('gives every new server its own port, even while the others are stopped', async () => {
    const input = { collectionId: 'c', collectionName: 'Store', createNewServer: true, requests: [] }
    await mockServerManager.importCollection(input)
    await mockServerManager.importCollection(input)
    await mockServerManager.create()
    expect(new Set(saved.map((s) => s.port)).size).toBe(3)
  })
})

describe('importing a collection with repeated routes', () => {
  const request = (id: string, url: string, extra = {}) => ({ id, method: 'GET' as const, url, name: id, ...extra })

  it('shares one route and keeps the extra examples', async () => {
    const server = await mockServerManager.importCollection({
      collectionId: 'c',
      collectionName: 'Users',
      createNewServer: true,
      requests: [
        request('all', '{{baseUrl}}/users'),
        request('admins', '{{baseUrl}}/users?role=admin'),
        request('empty', '{{baseUrl}}/users', { exampleBody: '[]', exampleStatus: 200 }),
        request('one', '{{baseUrl}}/users/:id'),
        request('one again', '{{baseUrl}}/users/:userId'),
        request('me', '{{baseUrl}}/users/me')
      ]
    })
    expect(server.routes.map((r) => r.path)).toEqual(['/users', '/users/:id', '/users/me'])
    expect(server.routes[0].responses.map((r) => r.body)).toContain('[]')
    expect(server.routes[0].responses).toHaveLength(2)
  })
})
