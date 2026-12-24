import { describe, expect, it } from 'vitest'
import { formatXml } from '@shared/lib/format-xml'
import { classifyResponse } from '@shared/lib/response-content'

describe('formatXml', () => {
  it('indents minified XML and keeps text elements on one line', () => {
    expect(formatXml('<?xml version="1.0"?><a x="1>0"><b>hi</b><c/><d></d><!-- n --></a>')).toBe(
      '<?xml version="1.0"?>\n<a x="1>0">\n  <b>hi</b>\n  <c/>\n  <d></d>\n  <!-- n -->\n</a>'
    )
  })

  it('keeps mixed content, CDATA and preserved whitespace as sent', () => {
    expect(formatXml('<r><p>a <b>b</b> c</p><s><![CDATA[<x> ]]></s></r>')).toBe(
      '<r>\n  <p>a <b>b</b> c</p>\n  <s><![CDATA[<x> ]]></s>\n</r>'
    )
    expect(formatXml('<r xml:space="preserve">  <a/>  </r>')).toBe('<r xml:space="preserve">  <a/>  </r>')
  })

  it('returns null for malformed or non-XML input', () => {
    for (const input of ['<a><b></a>', '<a>', '</a>', 'plain', '<a/> trailing', '<a attr="x></a>']) {
      expect(formatXml(input)).toBeNull()
    }
  })

  it('detects untyped XML by its declaration', () => {
    expect(classifyResponse('text/plain', false, '<?xml version="1.0"?><a/>')).toBe('xml')
    expect(classifyResponse('', false, '<div>')).toBe('text')
  })
})
