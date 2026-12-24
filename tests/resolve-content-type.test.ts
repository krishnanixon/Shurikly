import { describe, expect, it } from 'vitest'
import { resolveContentType } from '@shared/lib/decode-response'

const OCTET = 'application/octet-stream'
const text = (value: string) => new TextEncoder().encode(value)

describe('resolveContentType', () => {
  it('uses the attachment file name for a generic type', () => {
    const header = 'attachment; filename="61f5d55a-5fb9-4ea8-a0db-44d64e9d6fb5.xml"'
    expect(resolveContentType(OCTET, header, text('<?xml version="1.0"?><a/>'))).toBe('application/xml')
    expect(resolveContentType(OCTET, "attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf", text('%PDF-1.7'))).toBe('application/pdf')
  })

  it('sniffs the content when there is no file name', () => {
    expect(resolveContentType(OCTET, '', text('<?xml version="1.0"?><a/>'))).toBe('application/xml')
    expect(resolveContentType(OCTET, '', text('{"a":1}'))).toBe('text/plain')
  })

  it('keeps real binary files and declared types', () => {
    expect(resolveContentType(OCTET, 'attachment; filename=a.zip', text('PK'))).toBe(OCTET)
    expect(resolveContentType(OCTET, 'attachment; filename=a.xml', new Uint8Array([1, 0, 2]))).toBe(OCTET)
    expect(resolveContentType(OCTET, '', new Uint8Array([0xc3, 0x28]))).toBe(OCTET)
    expect(resolveContentType('application/zip', 'attachment; filename=a.xml', text('<a/>'))).toBe('application/zip')
  })
})
