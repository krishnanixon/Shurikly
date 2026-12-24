/** Chooses how a collection document is previewed. */
import { classifyResponse, type ResponseKind } from './response-content'

export type DocumentKind = ResponseKind | 'markdown'

const TYPE_BY_EXTENSION: Record<string, string> = {
  json: 'application/json',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  xml: 'application/xml',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  html: 'text/html',
  htm: 'text/html',
  svg: 'image/svg+xml',
  css: 'text/css',
  js: 'text/javascript'
}

/** The file extension wins: browsers leave many uploads untyped. */
export function documentKind(name: string, mimeType: string, isText: boolean): DocumentKind {
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (isText && (extension === 'md' || extension === 'markdown' || mimeType === 'text/markdown')) return 'markdown'
  const kind = classifyResponse(TYPE_BY_EXTENSION[extension] ?? mimeType, !isText)
  // Without text there is nothing to render for the text kinds.
  if (!isText && !['image', 'pdf', 'audio', 'video'].includes(kind)) return 'binary'
  return kind
}
