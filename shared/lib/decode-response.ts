/** How the HTTP engine decides whether a body is text, and in which charset to read it. */

const TEXT_CONTENT_TYPE_HINTS = [
  'text/', 'json', 'xml', 'javascript', 'ecmascript', 'html', 'csv', 'yaml', 'toml', 'graphql', 'sql',
  'x-www-form-urlencoded'
]

export function isTextContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase()
  // Office files are zip archives whose type names mention XML.
  if (lower.includes('openxmlformats') || lower.includes('opendocument')) return false
  return TEXT_CONTENT_TYPE_HINTS.some((hint) => lower.includes(hint)) || lower === ''
}

/** BOM first, then the `charset` parameter, then the XML declaration; UTF-8 otherwise. */
export function decodeText(bytes: Uint8Array, contentType: string): string {
  const bom =
    bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null
  const header = /charset\s*=\s*"?([^\s;"]+)/i.exec(contentType)?.[1]
  const prolog = /^<\?xml[^>]*?\sencoding\s*=\s*["']([\w-]+)["']/.exec(
    new TextDecoder('latin1').decode(bytes.subarray(0, 200))
  )?.[1]
  const charset = bom ?? header ?? prolog ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder().decode(bytes)
  }
}

/** Types that only say "a file", so the real type has to come from elsewhere. */
const GENERIC_TYPES = new Set([
  'application/octet-stream', 'binary/octet-stream', 'application/x-download', 'application/download',
  'application/force-download'
])

const TEXT_EXTENSIONS: Record<string, string> = {
  json: 'application/json', ndjson: 'application/x-ndjson', jsonl: 'application/x-ndjson', xml: 'application/xml',
  html: 'text/html', htm: 'text/html', svg: 'image/svg+xml', csv: 'text/csv', tsv: 'text/tab-separated-values',
  txt: 'text/plain', log: 'text/plain', md: 'text/markdown', yaml: 'application/yaml', yml: 'application/yaml',
  css: 'text/css', js: 'text/javascript'
}

const BINARY_EXTENSIONS: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm'
}

/**
 * The type to display a response as. Downloads are often labelled
 * `application/octet-stream`; for those, the attachment's file name and then the
 * bytes themselves decide. Every other declared type is returned unchanged.
 */
export function resolveContentType(contentType: string, contentDisposition: string, bytes: Uint8Array): string {
  if (!GENERIC_TYPES.has(contentType.split(';')[0].trim().toLowerCase())) return contentType

  const extension = /\.([a-z0-9]+)$/i.exec(dispositionFileName(contentDisposition))?.[1]?.toLowerCase() ?? ''
  if (BINARY_EXTENSIONS[extension]) return BINARY_EXTENSIONS[extension]

  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)
  if (!utf16 && bytes.subarray(0, 8000).includes(0)) return contentType
  if (TEXT_EXTENSIONS[extension]) return TEXT_EXTENSIONS[extension]
  // A known non-text extension (zip, xlsx, ...) stays a download.
  return extension ? contentType : (sniffContentType(bytes) ?? contentType)
}

function dispositionFileName(header: string): string {
  const extended = /filename\*\s*=\s*[\w-]*'[^']*'([^;]+)/i.exec(header)?.[1]
  if (extended) {
    try {
      return decodeURIComponent(extended.trim())
    } catch {
      return extended.trim()
    }
  }
  const match = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(header)
  return (match?.[1] ?? match?.[2] ?? '').trim()
}

function sniffContentType(bytes: Uint8Array): string | null {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 8))
  if (start.startsWith('%PDF-')) return 'application/pdf'
  if (start.startsWith('\x89PNG')) return 'image/png'
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (start.startsWith('GIF8')) return 'image/gif'
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
  } catch {
    return null
  }
  if (!text) return null
  if (/^<(!doctype html|html[\s>])/i.test(text)) return 'text/html'
  if (text.startsWith('<?xml')) return 'application/xml'
  // JSON is recognised by the viewer from a plain text body.
  return 'text/plain'
}
