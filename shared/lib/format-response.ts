/** Display-only formatters for text response bodies. Each returns null when the body cannot be formatted. */
import { formatXml } from './format-xml'
import type { ResponseKind } from './response-content'

/** Larger bodies are shown as sent: formatting runs on the UI thread. */
export const MAX_FORMAT_BYTES = 500_000

const FORMATTABLE: ResponseKind[] = ['html', 'css', 'javascript', 'yaml', 'xml', 'svg', 'ndjson', 'form']

export function isFormattable(kind: ResponseKind): boolean {
  return FORMATTABLE.includes(kind)
}

/** Prettier is loaded on demand so it stays out of the main bundle. */
async function prettify(body: string, kind: 'html' | 'css' | 'javascript' | 'yaml'): Promise<string> {
  const { format } = await import('prettier/standalone')
  const options = { printWidth: 100 }
  switch (kind) {
    case 'html': {
      const plugins = [await import('prettier/plugins/html')]
      return format(body, { ...options, parser: 'html', plugins })
    }
    case 'css': {
      const plugins = [await import('prettier/plugins/postcss')]
      return format(body, { ...options, parser: 'css', plugins })
    }
    case 'yaml': {
      const plugins = [await import('prettier/plugins/yaml')]
      return format(body, { ...options, parser: 'yaml', plugins })
    }
    case 'javascript': {
      const plugins = [await import('prettier/plugins/babel'), (await import('prettier/plugins/estree')).default]
      return format(body, { ...options, parser: 'babel', plugins })
    }
  }
}

function formatNdjson(body: string): string | null {
  try {
    return body
      .split('\n')
      // json-seq prefixes each record with a record separator.
      .map((line) => line.replaceAll(String.fromCharCode(30), '').trim())
      .filter(Boolean)
      .map((line) => JSON.stringify(JSON.parse(line), null, 2))
      .join('\n')
  } catch {
    return null
  }
}

/** One decoded `key=value` per line. */
function formatForm(body: string): string {
  return Array.from(new URLSearchParams(body.trim()), ([key, value]) => `${key}=${value}`).join('\n')
}

export async function formatResponseBody(body: string, kind: ResponseKind): Promise<string | null> {
  if (!body.trim() || body.length > MAX_FORMAT_BYTES) return null
  switch (kind) {
    case 'xml':
    case 'svg':
      return formatXml(body)
    case 'ndjson':
      return formatNdjson(body)
    case 'form':
      return formatForm(body)
    case 'html':
    case 'css':
    case 'javascript':
    case 'yaml':
      try {
        return await prettify(body, kind)
      } catch {
        return null
      }
    default:
      return null
  }
}

/** RFC 4180 parsing (quoted fields, doubled quotes, newlines inside quotes), capped at `maxRows`. */
export function parseDelimited(body: string, delimiter: ',' | '\t', maxRows = 1000): { rows: string[][]; truncated: boolean } {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const text = body.replace(/^\uFEFF/, '')

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') field += text[++i]
      else quoted = false
    } else if (char === '"' && field === '') {
      quoted = true
    } else if (char === delimiter) {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      if (rows.length === maxRows) return { rows, truncated: i < text.length - 1 }
    } else {
      field += char
    }
  }

  if (field !== '' || row.length) rows.push([...row, field])
  return { rows, truncated: false }
}
