// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { formatXml } from '../src/modules/api-studio/services/formatXml'
import { jsonOrText } from '../shared/lib/importers/common'

describe('formatXml', () => {
  it('indents nested elements and keeps the declaration', () => {
    const out = formatXml('<?xml version="1.0"?><a x="1"><b>hi</b><c/></a>')
    expect(out).toBe('<?xml version="1.0"?>\n<a x="1">\n  <b>hi</b>\n  <c/>\n</a>')
  })
  it('returns null for malformed xml', () => {
    expect(formatXml('<a><b></a>')).toBeNull()
  })
})

describe('importer body detection', () => {
  it('detects xml by mime and by content', () => {
    expect(jsonOrText('<a/>', 'application/xml').type).toBe('xml')
    expect(jsonOrText('<root><x>1</x></root>').type).toBe('xml')
    expect(jsonOrText('plain text').type).toBe('text')
  })
})
