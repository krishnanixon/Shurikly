import { describe, expect, it } from 'vitest'
import { decodeBase64Content, findAttachments } from '@shared/lib/embedded-content'

const b64 = (text: string) => Buffer.from(text, 'utf-8').toString('base64')
const pdf = b64('%PDF-1.7\n' + 'x'.repeat(100))
const xml = `<Invoice><cbc:EmbeddedDocumentBinaryObject \n  mimeCode="application/pdf" \n  filename="PO01.pdf">${pdf}</cbc:EmbeddedDocumentBinaryObject><cbc:ID>123</cbc:ID></Invoice>`

describe('base64 content', () => {
  it('decodes a base64 body, also when quoted, wrapped or a data URI', () => {
    const encoded = b64(xml)
    for (const body of [encoded, `"${encoded}"`, encoded.replace(/(.{76})/g, '$1\r\n'), `data:application/xml;base64,${encoded}`]) {
      expect(decodeBase64Content(body)).toMatchObject({ contentType: 'application/xml', data: xml, isBinary: false })
    }
    expect(decodeBase64Content(pdf)).toMatchObject({ contentType: 'application/pdf', isBinary: true, dataBase64: pdf })
    expect(decodeBase64Content(b64('{"name":"café"}'))).toMatchObject({ contentType: 'application/json', data: '{"name":"café"}' })
  })

  it('leaves tokens and ordinary text alone', () => {
    for (const body of ['', 'OK', 'abcdefghijklmnop', b64('just a sentence of text'), '{"a":1}', '<a/>']) {
      expect(decodeBase64Content(body)).toBeNull()
    }
  })

  it('finds files embedded in XML and JSON', () => {
    expect(findAttachments(xml)).toMatchObject([{ name: 'PO01.pdf', contentType: 'application/pdf' }])
    expect(findAttachments(JSON.stringify({ doc: { fileName: 'a.pdf', content: pdf }, id: 'x' }))).toMatchObject([
      { name: 'a.pdf', contentType: 'application/pdf' }
    ])
    expect(findAttachments('<a><b>123</b></a>')).toEqual([])
  })
})
