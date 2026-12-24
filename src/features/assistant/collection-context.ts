import type { ApiCollection, CollectionDocument } from '@shared/types/api-studio'
import { redactBodyContent, redactCollection, redactText } from '@shared/lib/redact-secrets'

export const CONTEXT_LIMIT = 50_000
const DOCUMENT_LIMIT = 20_000
const BODY_LIMIT = 400

/** Files that exist to hold configuration values are never sent. */
const SECRET_FILE = /(^|\.)env($|\.)|\.(pem|key|pfx|p12)$|environment\.json$/i

export interface CollectionContext {
  text: string
  requests: number
  /** Documents whose text is included. */
  documents: number
  /** Attached files that can't be read (PDF, images, Office) or are withheld. */
  unread: string[]
  truncated: boolean
}

const readable = (doc: CollectionDocument): boolean => Boolean(doc.text?.trim()) && !SECRET_FILE.test(doc.name) && !doc.mimeType.startsWith('image/')

/** A collection and its text attachments as reference material for one question. */
export function collectionContext(collection: ApiCollection): CollectionContext {
  const safe = redactCollection(collection)
  const documents = collection.documents ?? []
  let truncated = false
  const clip = (text: string, limit: number) => {
    if (text.length <= limit) return text
    truncated = true
    return `${text.slice(0, limit)}\n[cut off]`
  }

  const docText = documents.filter(readable).map((d) => `### Document: ${d.name}\n${clip(redactBodyContent(d.text!), DOCUMENT_LIMIT)}`)
  const folders = new Map(safe.folders.map((f) => [f.id, f.name]))
  const requests = safe.requests.map((r) => {
    const headers = r.headers.filter((h) => h.enabled && h.key.trim()).map((h) => h.key)
    return [
      `- ${r.method} ${r.url} — ${r.name}${r.folderId ? ` [${folders.get(r.folderId) ?? 'folder'}]` : ''}`,
      r.description ? `  ${redactText(r.description).slice(0, BODY_LIMIT)}` : '',
      r.auth?.type && r.auth.type !== 'none' ? `  auth: ${r.auth.type}` : '',
      headers.length ? `  headers: ${headers.join(', ')}` : '',
      r.body?.type !== 'none' && r.body?.content ? `  body: ${r.body.content.replace(/\s+/g, ' ').slice(0, BODY_LIMIT)}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  })

  // Documents come first: they are what questions are usually about, and the list is cut from the end.
  const text = clip(
    [`Collection: ${safe.name}`, safe.description ? redactText(safe.description) : '', ...docText, `### Requests\n${requests.join('\n')}`]
      .filter(Boolean)
      .join('\n\n'),
    CONTEXT_LIMIT
  )
  return { text, requests: requests.length, documents: docText.length, unread: documents.filter((d) => !readable(d)).map((d) => d.name), truncated }
}
