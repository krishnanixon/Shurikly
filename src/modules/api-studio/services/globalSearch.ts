import { requestProtocolLabel } from '../types/api.types'
import type { ApiCollection } from '../types/api.types'
import { noteParts } from './notes'

export type SearchHit = {
  key: string
  collectionId: string
  /** Method, or what kind of thing this is. */
  badge: string
  title: string
  detail: string
} & (
  | { kind: 'request'; requestId: string }
  | { kind: 'collection' }
  | { kind: 'folder'; folderId: string }
  | { kind: 'document'; docId: string }
)

/** Text around the first match, so a hit inside a long document shows why it matched. */
function snippet(text: string, term: string): string {
  const at = text.toLowerCase().indexOf(term)
  if (at < 0) return ''
  return text.slice(Math.max(0, at - 30), at + 70).replace(/\s+/g, ' ').trim()
}

/**
 * Requests, collections, folders, documents and notes matching every word of the query.
 * Name matches come before matches found only in a URL, description or content.
 */
export function searchWorkspace(collections: ApiCollection[], query: string, limit = 50): SearchHit[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  const byName: SearchHit[] = []
  const byContent: SearchHit[] = []

  const consider = (hit: SearchHit, name: string, rest: string) => {
    const lowerName = name.toLowerCase()
    if (terms.every((t) => lowerName.includes(t))) return void byName.push(hit)
    const all = `${lowerName}\n${rest.toLowerCase()}`
    if (!terms.every((t) => all.includes(t))) return
    const inContent = terms.map((t) => snippet(rest, t)).find(Boolean)
    byContent.push(inContent ? { ...hit, detail: `${hit.detail} · ${inContent}` } : hit)
  }

  for (const c of collections) {
    const base = { collectionId: c.id }
    consider(
      { ...base, kind: 'collection', key: c.id, badge: 'Collection', title: c.name, detail: `${c.requests.length} requests` },
      c.name,
      c.description ?? ''
    )
    for (const f of c.folders) {
      consider({ ...base, kind: 'folder', folderId: f.id, key: f.id, badge: 'Folder', title: f.name, detail: c.name }, f.name, '')
    }
    for (const r of c.requests) {
      consider(
        { ...base, kind: 'request', requestId: r.id, key: `${c.id}:${r.id}`, badge: requestProtocolLabel(r), title: r.name, detail: c.name },
        r.name,
        `${r.url}\n${r.description ?? ''}`
      )
    }
    for (const d of c.documents ?? []) {
      const title = d.note ? noteParts(d.name).title || 'Untitled' : d.name
      consider(
        { ...base, kind: 'document', docId: d.id, key: d.id, badge: d.note ? 'Note' : 'Document', title, detail: c.name },
        title,
        d.text ?? ''
      )
    }
  }
  return [...byName, ...byContent].slice(0, limit)
}
