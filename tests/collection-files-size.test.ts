import { describe, expect, it } from 'vitest'
import { fitsInWorkspace, imageSrc, MAX_ATTACHMENT_CHARS } from '../src/modules/api-studio/services/collectionFiles'
import type { ApiCollection, CollectionDocument } from '../src/modules/api-studio/types/api.types'

const doc = (patch: Partial<CollectionDocument>) => ({ mimeType: 'image/png', ...patch }) as CollectionDocument

describe('collection attachments', () => {
  it('refuses files that would push the workspace past its size cap', () => {
    const collections = [{ documents: [doc({ dataBase64: 'a'.repeat(MAX_ATTACHMENT_CHARS - 10) })] }] as ApiCollection[]
    expect(fitsInWorkspace(collections, [doc({ dataBase64: 'a'.repeat(10) })])).toBe(true)
    expect(fitsInWorkspace(collections, [doc({ dataBase64: 'a'.repeat(11) })])).toBe(false)
  })

  it('builds an image source for binary and text images', () => {
    expect(imageSrc(doc({ dataBase64: 'AAAA' }))).toBe('data:image/png;base64,AAAA')
    expect(imageSrc(doc({ mimeType: 'image/svg+xml', text: '<svg/>' }))).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')
  })
})
