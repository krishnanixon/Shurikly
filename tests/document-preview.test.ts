import { describe, expect, it } from 'vitest'
import { documentKind } from '@shared/lib/document-preview'

describe('documentKind', () => {
  it('uses the extension, then the mime type', () => {
    expect(documentKind('Notes.md', 'text/plain', true)).toBe('markdown')
    expect(documentKind('spec.yml', '', true)).toBe('yaml')
    expect(documentKind('a.xml', 'text/plain', true)).toBe('xml')
    expect(documentKind('readme.txt', 'text/plain', true)).toBe('text')
    expect(documentKind('guide.pdf', 'application/pdf', false)).toBe('pdf')
    expect(documentKind('shot.png', 'image/png', false)).toBe('image')
    expect(documentKind('plan.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', false)).toBe('binary')
  })
})
