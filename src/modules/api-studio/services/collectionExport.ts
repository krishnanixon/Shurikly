import { PRODUCT_NAME } from '@shared/constants/product'
import { redactCollection } from '@shared/lib/redact-secrets'
import { stripFileBytes } from '@shared/lib/workspace-document'
import type { ApiCollection } from '../types/api.types'
import { generateSnippet } from './codeGenerator'
import {
  buildCollectionAiSummary,
  buildCollectionHtml,
  buildCollectionMarkdown,
  markdownToSimpleHtml,
  type CollectionDocumentOptions
} from './collectionDocument'
import { collectionExportFileName, saveCollectionExportFile } from './collectionFile'
import { markdownToDocx } from './docxWriter'

export const WATERMARK = `Generated with ${PRODUCT_NAME}`

export type DocumentFormat = 'markdown' | 'html' | 'pdf' | 'docx'
export type QuickExportFormat = 'pdf' | 'docx' | 'curl'

export function collectionForExport(collection: ApiCollection, redactSecrets: boolean): ApiCollection {
  return redactSecrets ? redactCollection(collection) : stripFileBytes(collection)
}

export function buildCurlBundle(collection: ApiCollection): string {
  const parts = [`#!/usr/bin/env bash`, `# ${collection.name} — ${WATERMARK}`, `# ${new Date().toISOString()}`, '']
  for (const req of collection.requests) {
    if (req.requestType === 'websocket') {
      parts.push(`# SKIP WebSocket: ${req.name}`, '')
      continue
    }
    parts.push(`# --- ${req.method} ${req.name} ---`)
    try {
      parts.push(generateSnippet(req, 'curl', collection))
    } catch {
      parts.push(`# Unable to generate cURL for ${req.name}`)
    }
    parts.push('', 'echo', '')
  }
  return parts.join('\n')
}

const PRINT_CSS = `<style>
  body{font:13px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;margin:0;padding:0}
  h1{font-size:24px;margin:0 0 12px}h2{font-size:18px;margin:22px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}
  h3{font-size:15px;margin:16px 0 6px}code,pre{font-family:Menlo,Consolas,monospace;font-size:11.5px}
  pre{background:#f5f5f5;border:1px solid #e3e3e3;border-radius:4px;padding:8px;white-space:pre-wrap;word-break:break-word}
  table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}
  th{background:#f3f3f3}h2,h3,table,pre{page-break-inside:avoid}
  .shurikly-watermark{margin-top:32px;padding-top:8px;border-top:1px solid #eee;color:#999;font-size:11px;text-align:center}
</style>`

const escapeTitle = (s: string) => s.replace(/[<&>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export function withWatermarkMarkdown(markdown: string): string {
  return markdown.includes(WATERMARK) ? markdown : `${markdown.trimEnd()}\n\n---\n\n_${WATERMARK}_\n`
}

/** A full HTML page for a document, with print styles and the watermark. */
export function documentHtml(collection: ApiCollection, bodyHtml: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeTitle(collection.name)}</title>${PRINT_CSS}</head><body>${bodyHtml}<div class="shurikly-watermark">${WATERMARK}</div></body></html>`
}

/**
 * The collection's document as Markdown. With `useAi`, the configured provider
 * (Claude or any other) rewrites it; without one, or on failure, the structured
 * document is used, so export always works offline.
 */
export async function resolveCollectionMarkdown(
  collection: ApiCollection,
  options: CollectionDocumentOptions,
  useAi: boolean
): Promise<{ markdown: string; ai: boolean; note?: string }> {
  if (options.redactSecrets !== false) collection = redactCollection(collection)
  const base = buildCollectionMarkdown(collection, options)
  if (!useAi) return { markdown: base, ai: false }
  const ai = window.electronAPI?.apiStudio?.ai?.documentCollection
  if (!ai) return { markdown: base, ai: false, note: 'AI unavailable — used the structured document' }
  try {
    const res = await ai({ collectionName: collection.name, collectionSummary: buildCollectionAiSummary(collection), baseMarkdown: base, projectId: null })
    if (!res.success || !res.data?.trim()) return { markdown: base, ai: false, note: res.error ? `AI skipped: ${res.error}` : 'AI returned nothing — used the structured document' }
    return { markdown: res.data, ai: true }
  } catch (e) {
    return { markdown: base, ai: false, note: e instanceof Error ? `AI skipped: ${e.message}` : 'AI skipped' }
  }
}

/**
 * Saves a document in the chosen format. `markdown` is the source text; when it is
 * omitted for HTML/PDF the richer structured HTML is used instead.
 */
export async function saveCollectionDocument(
  collection: ApiCollection,
  format: DocumentFormat,
  options: CollectionDocumentOptions,
  markdown?: string
): Promise<boolean> {
  // Code examples are generated from raw requests, so mask secrets in the source too.
  if (options.redactSecrets !== false) collection = redactCollection(collection)
  const name = collectionExportFileName(collection.name, format)
  if (format === 'markdown') return saveCollectionExportFile(name, withWatermarkMarkdown(markdown ?? buildCollectionMarkdown(collection, options)), 'markdown')
  if (format === 'docx') {
    const bytes = markdownToDocx(markdown ?? buildCollectionMarkdown(collection, options), { title: collection.name, watermark: WATERMARK })
    return saveCollectionExportFile(name, bytes, 'docx')
  }
  const body = markdown !== undefined ? markdownToSimpleHtml(markdown) : buildCollectionHtml(collection, options)
  return saveCollectionExportFile(name, documentHtml(collection, body), format)
}

export const DEFAULT_DOC_OPTIONS: CollectionDocumentOptions = { redactSecrets: true, includeScripts: false, includeCodeExamples: true }

/** One-click export used by toolbars and the assistant. Secrets are always masked. */
export async function quickExportCollection(collection: ApiCollection, format: QuickExportFormat, markdown?: string): Promise<boolean> {
  if (format === 'curl') {
    return saveCollectionExportFile(collectionExportFileName(collection.name, 'curl'), buildCurlBundle(collectionForExport(collection, true)), 'curl')
  }
  return saveCollectionDocument(collection, format, DEFAULT_DOC_OPTIONS, markdown)
}
