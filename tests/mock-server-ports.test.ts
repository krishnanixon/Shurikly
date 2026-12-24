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
