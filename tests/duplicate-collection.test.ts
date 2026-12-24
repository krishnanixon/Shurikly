import { describe, expect, it } from 'vitest'
import { cloneCollection } from '../src/modules/api-studio/services/duplicateCollection'
import type { ApiCollection, ApiRequest } from '../src/modules/api-studio/types/api.types'

const source: ApiCollection = {
  id: 'c1',
  name: 'Shop',
  description: 'demo',
  folders: [
    { id: 'child', name: 'Child', parentId: 'root' },
    { id: 'root', name: 'Root', parentId: null }
  ],
  requests: [
    { id: 'r1', name: 'In child', folderId: 'child' } as ApiRequest,
    { id: 'r2', name: 'At root', folderId: null } as ApiRequest
  ],
  documents: [{ id: 'd1', name: 'a.md', mimeType: 'text/markdown', size: 1, text: 'a', createdAt: '', updatedAt: '' }],
  folder: { path: '/tmp/shop' },
  source: { kind: 'code-scanner', rootPath: '/tmp/app', scannedAt: '' },
  createdAt: '',
  updatedAt: ''
}

describe('cloneCollection', () => {
  it('gives everything new ids and keeps the folder tree', () => {
    const copy = cloneCollection(source, ['Shop'])
    const child = copy.folders.find((f) => f.name === 'Child')!
    const root = copy.folders.find((f) => f.name === 'Root')!

    expect(copy.id).not.toBe(source.id)
    expect(child.parentId).toBe(root.id)
    expect(root.parentId).toBeNull()
    expect(copy.requests.map((r) => r.folderId)).toEqual([child.id, null])
    expect(copy.requests.map((r) => r.id)).not.toContain('r1')
    expect(copy.documents![0]).toMatchObject({ name: 'a.md', text: 'a' })
    expect(copy.documents![0].id).not.toBe('d1')
  })

  it('detaches from the folder link and scanner origin, without touching the original', () => {
    const copy = cloneCollection(source, ['Shop'])
    expect(copy.folder).toBeUndefined()
    expect(copy.source).toBeUndefined()
    expect(source.folder?.path).toBe('/tmp/shop')
    expect(source.folders[0].id).toBe('child')
  })

  it('numbers repeated copies', () => {
    expect(cloneCollection(source, ['Shop']).name).toBe('Shop (copy)')
    expect(cloneCollection(source, ['Shop', 'Shop (copy)']).name).toBe('Shop (copy 2)')
  })
})
