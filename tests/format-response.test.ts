import { describe, expect, it } from 'vitest'
import { decodeText, isTextContentType } from '@shared/lib/decode-response'
import { formatResponseBody, parseDelimited } from '@shared/lib/format-response'
import { classifyResponse } from '@shared/lib/response-content'

describe('response formatting', () => {
  it('classifies each text type', () => {
    const cases = {
      'text/css': 'css',
      'application/javascript': 'javascript',
      'application/yaml': 'yaml',
      'text/csv; charset=utf-8': 'csv',
      'application/x-www-form-urlencoded': 'form',
      'application/x-ndjson': 'ndjson',
      'application/soap+xml': 'xml'
    }
    for (const [type, kind] of Object.entries(cases)) expect(classifyResponse(type, false)).toBe(kind)
  })

  it('formats each supported kind', async () => {
    expect(await formatResponseBody('a{color:red}', 'css')).toBe('a {\n  color: red;\n}\n')
    expect(await formatResponseBody('const a={b:1}', 'javascript')).toBe('const a = { b: 1 };\n')
    expect(await formatResponseBody('a:    1', 'yaml')).toBe('a: 1\n')
    expect(await formatResponseBody('<ul><li>a</li><li>b</li></ul>', 'html')).toContain('\n  <li>a</li>\n')
    expect(await formatResponseBody('{"a":1}\n{"a":2}\n', 'ndjson')).toBe('{\n  "a": 1\n}\n{\n  "a": 2\n}')
    expect(await formatResponseBody('a=1&b=x+y%21', 'form')).toBe('a=1\nb=x y!')
  })

  it('returns null when a body cannot be formatted', async () => {
    expect(await formatResponseBody('a{', 'css')).toBeNull()
    expect(await formatResponseBody('{bad', 'ndjson')).toBeNull()
  })

  it('parses quoted CSV fields and caps rows', () => {
    expect(parseDelimited('a,b\r\n"x,1","say ""hi""\nbye"\r\n', ',').rows).toEqual([
      ['a', 'b'],
      ['x,1', 'say "hi"\nbye']
    ])
    expect(parseDelimited('a\nb\nc\n', ',', 2)).toEqual({ rows: [['a'], ['b']], truncated: true })
  })

  it('decodes by declared charset and keeps office files binary', () => {
    const latin1 = Uint8Array.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>\xe9</a>', (c) => c.charCodeAt(0))
    expect(decodeText(latin1, 'application/xml')).toContain('<a>é</a>')
    expect(decodeText(Uint8Array.from([0xff, 0xfe, 0x3c, 0, 0x61, 0]), 'text/xml')).toBe('<a')
    expect(isTextContentType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(false)
    expect(isTextContentType('application/atom+xml')).toBe(true)
  })
})
