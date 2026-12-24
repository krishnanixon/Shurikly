/**
 * Indents XML for display. Only whitespace between elements changes: text,
 * CDATA, comments, mixed content and `xml:space="preserve"` blocks are kept as
 * sent. Returns null when the document is not well-formed enough to re-indent,
 * so the caller can show it untouched.
 */

interface XmlNode {
  kind: 'element' | 'text' | 'other'
  start: number
  end: number
  /** Opening tag for elements, the whole token otherwise. */
  open: string
  close: string
  children: XmlNode[]
}

// Comment, CDATA, processing instruction, DOCTYPE, tag (quoted values may hold ">"), text.
const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<\/?[^\s<>/!?](?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/y

/** Deeper than this, indentation alone would dwarf the document. */
const MAX_DEPTH = 200

const tagName = (tag: string) => /^<\/?([^\s/>]+)/.exec(tag)?.[1] ?? ''

function parse(source: string): XmlNode[] | null {
  const root: XmlNode = { kind: 'element', start: 0, end: source.length, open: '', close: '', children: [] }
  const stack = [root]
  TOKEN.lastIndex = 0

  while (TOKEN.lastIndex < source.length) {
    const start = TOKEN.lastIndex
    const match = TOKEN.exec(source)
    if (!match) return null
    const token = match[0]
    const end = start + token.length
    const parent = stack[stack.length - 1]

    if (token.startsWith('</')) {
      if (stack.length === 1 || tagName(parent.open) !== tagName(token)) return null
      parent.close = token
      parent.end = end
      stack.pop()
      continue
    }

    const isTag = token.startsWith('<') && token[1] !== '!' && token[1] !== '?'
    const isText = !token.startsWith('<') || token.startsWith('<![CDATA[')
    const node: XmlNode = {
      kind: isTag ? 'element' : isText ? 'text' : 'other',
      start,
      end,
      open: token,
      close: '',
      children: []
    }
    parent.children.push(node)
    if (isTag && !token.endsWith('/>')) {
      if (stack.length > MAX_DEPTH) return null
      stack.push(node)
    }
  }

  return stack.length === 1 ? root.children : null
}

export function formatXml(source: string): string | null {
  const input = source.replace(/^\uFEFF/, '').trim()
  if (!input.startsWith('<')) return null
  const nodes = parse(input)
  if (!nodes?.some((node) => node.kind === 'element')) return null
  // Text outside the root element means this is not XML.
  if (nodes.some((node) => node.kind === 'text' && node.open.trim())) return null

  const lines: string[] = []
  const write = (node: XmlNode, depth: number) => {
    const indent = '  '.repeat(depth)
    if (node.kind !== 'element') {
      lines.push(indent + node.open.trim())
      return
    }
    const children = node.children.filter((child) => child.kind !== 'text' || child.open.trim())
    const hasText = children.some((child) => child.kind === 'text')
    if (hasText || /\sxml:space\s*=\s*["']preserve["']/.test(node.open)) {
      lines.push(indent + input.slice(node.start, node.end))
    } else if (children.length === 0) {
      lines.push(indent + node.open + node.close)
    } else {
      lines.push(indent + node.open)
      for (const child of children) write(child, depth + 1)
      lines.push(indent + node.close)
    }
  }

  for (const node of nodes) if (node.kind !== 'text') write(node, 0)
  return lines.join('\n')
}
