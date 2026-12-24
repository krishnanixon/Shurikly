import { describe, expect, it } from 'vitest'
import { detectFormat, newNote, noteFields, noteParts } from '../src/modules/api-studio/services/notes'

describe('collection notes', () => {
  it('round-trips the title and format through the document name', () => {
    expect(noteParts(noteFields('v1.2 payload', 'json', '{}').name)).toEqual({ title: 'v1.2 payload', ext: 'json' })
    expect(noteParts(newNote().name)).toEqual({ title: '', ext: 'txt' })
  })

  it('detects pasted formats and leaves plain text alone', () => {
    expect(detectFormat(' {"a":1} ')).toBe('json')
    expect(detectFormat('<?xml version="1.0"?><a/>')).toBe('xml')
    expect(detectFormat('curl https://example.test')).toBe('sh')
    expect(detectFormat('{not json')).toBeNull()
    expect(detectFormat('remember to rotate the token')).toBeNull()
  })
})
