import { describe, expect, it } from 'vitest'
import { searchWorkspace } from '../src/modules/api-studio/services/globalSearch'
import type { ApiCollection } from '../src/modules/api-studio/types/api.types'

const collections = [
  {
    id: 'c1',
    name: 'Taxilla',
    folders: [],
    requests: [{ id: 'r1', name: 'Token', method: 'POST', url: 'https://example.test/oauth/token', description: '' }],
    documents: [
      { id: 'd1', name: 'guide.md', mimeType: 'text/markdown', text: 'Rotate the token monthly' },
      { id: 'n1', name: 'payload.json', note: true, mimeType: 'application/json', text: '{"invoice":1}' }
    ]
  }
] as unknown as ApiCollection[]

describe('global search', () => {
  it('finds requests by URL, and documents and notes by content', () => {
    expect(searchWorkspace(collections, 'oauth').map((h) => h.title)).toEqual(['Token'])
    expect(searchWorkspace(collections, 'invoice').map((h) => [h.badge, h.title])).toEqual([['Note', 'payload']])
  })

  it('ranks name matches first and needs every word', () => {
    expect(searchWorkspace(collections, 'token').map((h) => h.title)).toEqual(['Token', 'guide.md'])
    expect(searchWorkspace(collections, 'token invoice')).toEqual([])
    expect(searchWorkspace(collections, '  ')).toEqual([])
  })
})
