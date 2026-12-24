/** Finds base64 payloads in a response: the whole body, or files embedded in XML or JSON. */
import { decodeText } from './decode-response'

export interface EmbeddedContent {
  name: string
  contentType: string
  isBinary: boolean
  /** Decoded text; empty for binary files. */
  data: string
  /** Set for binary files only. */
  dataBase64?: string
  sizeBytes: number
}

const MAX_BASE64_CHARS = 30_000_000
const MAX_ATTACHMENTS = 20
/** Shorter values inside a document are ids and hashes, not files. */
const MIN_EMBEDDED_CHARS = 64

const BINARY_SIGNATURES: [signature: string, contentType: string][] = [
  ['%PDF-', 'application/pdf'],
  ['\x89PNG', 'image/png'],
  ['\xff\xd8\xff', 'image/jpeg'],
  ['GIF8', 'image/gif']
]

/**
 * Decodes `value` when it is base64 of something recognisable (XML, HTML, JSON,
 * PDF or an image). Anything else returns null, so ordinary tokens stay as sent.
 */
export function decodeBase64Content(value: string, name = 'decoded'): EmbeddedContent | null {
  if (value.length > MAX_BASE64_CHARS) return null
  const base64 = value
    .trim()
    // APIs often return the payload as a JSON string or a data URI.
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/^data:[\w.+/-]*;base64,/, '')
    .replace(/\\[rn]|\s/g, '')
    .replace(/\\\//g, '/')
  if (base64.length < 16 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null

  const binary = atob(base64)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))

  const signature = BINARY_SIGNATURES.find(([start]) => binary.startsWith(start))
  if (signature) return { name, contentType: signature[1], isBinary: true, data: '', dataBase64: base64, sizeBytes: bytes.length }

  const text = decodeText(bytes, '').replace(/^\uFEFF/, '')
  const contentType = textContentType(text.trim())
  return contentType ? { name, contentType, isBinary: false, data: text, sizeBytes: bytes.length } : null
}

function textContentType(text: string): string | null {
  if (/^<(!doctype html|html[\s>])/i.test(text)) return 'text/html'
  if (/^<[?!]?[A-Za-z-]/.test(text) && text.endsWith('>')) return 'application/xml'
  if (!/^[[{]/.test(text)) return null
  try {
    JSON.parse(text)
    return 'application/json'
  } catch {
    return null
  }
}

/** Base64 files carried inside an XML or JSON body, such as a UBL invoice's PDF. */
export function findAttachments(body: string): EmbeddedContent[] {
  if (body.length > MAX_BASE64_CHARS) return []
  const found: EmbeddedContent[] = []
  const add = (value: string, name: string | undefined) => {
    if (found.length >= MAX_ATTACHMENTS || value.length < MIN_EMBEDDED_CHARS) return
    const content = decodeBase64Content(value, name || `attachment-${found.length + 1}`)
    if (content) found.push(content)
  }

  const trimmed = body.trimStart()
  if (trimmed.startsWith('<')) {
    for (const match of body.matchAll(/<([^\s/<>!?]+)([^<>]*)>([A-Za-z0-9+/=\s]{64,})<\/\1\s*>/g)) {
      add(match[3], /\bfilename\s*=\s*["']([^"']+)["']/i.exec(match[2])?.[1])
    }
  } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(body)
    } catch {
      return found
    }
    const queue: { value: unknown; name?: string }[] = [{ value: parsed }]
    for (let i = 0; i < queue.length && found.length < MAX_ATTACHMENTS; i++) {
      const { value, name } = queue[i]
      if (typeof value === 'string') add(value, name)
      else if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>
        const fileName = [record.filename, record.fileName, record.name].find((v) => typeof v === 'string') as string | undefined
        for (const [key, child] of Object.entries(record)) queue.push({ value: child, name: fileName ?? key })
      }
    }
  }
  return found
}
