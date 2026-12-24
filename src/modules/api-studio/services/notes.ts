import { v4 as uuidv4 } from 'uuid'
import type { CollectionDocument } from '../types/api.types'

/** Notes are text collection documents flagged `note`; the file extension carries the format. */
export const NOTE_FORMATS = [
  { ext: 'txt', label: 'Text', mimeType: 'text/plain' },
  { ext: 'md', label: 'Markdown', mimeType: 'text/markdown' },
  { ext: 'json', label: 'JSON', mimeType: 'application/json' },
  { ext: 'xml', label: 'XML', mimeType: 'application/xml' },
  { ext: 'yaml', label: 'YAML', mimeType: 'application/yaml' },
  { ext: 'sql', label: 'SQL', mimeType: 'application/sql' },
  { ext: 'sh', label: 'Shell / cURL', mimeType: 'text/x-shellscript' },
  { ext: 'js', label: 'JavaScript', mimeType: 'text/javascript' },
  { ext: 'csv', label: 'CSV', mimeType: 'text/csv' }
] as const

export type NoteExt = (typeof NOTE_FORMATS)[number]['ext']

export const noteFormat = (ext: string) => NOTE_FORMATS.find((f) => f.ext === ext) ?? NOTE_FORMATS[0]

export function noteParts(name: string): { title: string; ext: NoteExt } {
  const dot = name.lastIndexOf('.')
  const ext = noteFormat(name.slice(dot + 1)).ext
  return { title: dot >= 0 && name.slice(dot + 1) === ext ? name.slice(0, dot) : name, ext }
}

/** The stored fields of a note, derived from what the editor holds. */
export function noteFields(title: string, ext: NoteExt, text: string) {
  return { name: `${title}.${ext}`, mimeType: noteFormat(ext).mimeType, text, size: new Blob([text]).size }
}

export function newNote(): CollectionDocument {
  const now = new Date().toISOString()
  return { id: uuidv4(), note: true, createdAt: now, updatedAt: now, ...noteFields('', 'txt', '') }
}

/** Picks a format for pasted text, so JSON and XML highlight without choosing by hand. */
export function detectFormat(text: string): NoteExt | null {
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed)) {
    try {
      JSON.parse(trimmed)
      return 'json'
    } catch {
      return null
    }
  }
  if (/^<[?!a-z_]/i.test(trimmed) && trimmed.endsWith('>')) return 'xml'
  if (/^curl\s/.test(trimmed)) return 'sh'
  return null
}
