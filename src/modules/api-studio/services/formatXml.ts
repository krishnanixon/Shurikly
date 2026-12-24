/** Pretty-print XML with two-space indent. Returns null when the text is not well-formed. */
export function formatXml(value: string): string | null {
  const text = value.trim()
  if (!text) return value
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) return null

  const out: string[] = []
  const decl = text.match(/^<\?xml[^>]*\?>/)
  if (decl) out.push(decl[0])

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;')

  const walk = (node: Node, depth: number): void => {
    const pad = '  '.repeat(depth)
    if (node.nodeType === 1) {
      const el = node as Element
      const attrs = Array.from(el.attributes).map((a) => ` ${a.name}="${escAttr(a.value)}"`).join('')
      const kids = Array.from(el.childNodes).filter((n) => !(n.nodeType === 3 && !(n.textContent ?? '').trim()))
      if (kids.length === 0) return void out.push(`${pad}<${el.tagName}${attrs}/>`)
      if (kids.length === 1 && kids[0].nodeType === 3) {
        return void out.push(`${pad}<${el.tagName}${attrs}>${esc((kids[0].textContent ?? '').trim())}</${el.tagName}>`)
      }
      out.push(`${pad}<${el.tagName}${attrs}>`)
      kids.forEach((k) => walk(k, depth + 1))
      out.push(`${pad}</${el.tagName}>`)
    } else if (node.nodeType === 3) {
      out.push(pad + esc((node.textContent ?? '').trim()))
    } else if (node.nodeType === 4) {
      out.push(`${pad}<![CDATA[${node.textContent}]]>`)
    } else if (node.nodeType === 8) {
      out.push(`${pad}<!--${node.textContent}-->`)
    }
  }
  Array.from(doc.childNodes).forEach((n) => { if (n.nodeType !== 7) walk(n, 0) })
  return out.join('\n')
}
