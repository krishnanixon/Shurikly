import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { documentKind } from '@shared/lib/document-preview'
import { formatResponseBody, isFormattable } from '@shared/lib/format-response'
import { base64ToBytes } from '@shared/lib/response-content'
import { RequestCodeEditor } from './RequestCodeEditor'
import { CsvTable } from './response/CsvTable'
import type { CollectionDocument } from '../types/api.types'

const CODE_EXTENSIONS: Record<string, string> = {
  json: 'json',
  ndjson: 'json',
  xml: 'xml',
  yaml: 'yaml',
  css: 'css',
  javascript: 'js'
}

/** Read-only rendering of one collection document. */
export function DocumentPreview({ doc }: { doc: CollectionDocument }) {
  const kind = documentKind(doc.name, doc.mimeType, doc.text !== undefined)
  const text = doc.text ?? ''

  if (kind === 'binary') return <Notice>No preview for this file type. Download it to open it.</Notice>
  if (kind === 'image' || kind === 'pdf' || kind === 'audio' || kind === 'video') return <FilePreview doc={doc} kind={kind} />
  if (!text.trim()) return <Notice>This document is empty.</Notice>

  if (kind === 'markdown') {
    return (
      <div className="markdown-body h-full overflow-auto break-words p-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_h1]:mb-2 [&_h2]:mb-2 [&_h2]:mt-3 [&_h3]:mt-2 [&_ol]:list-decimal [&_ul]:list-disc [&_a]:text-primary [&_a]:underline">
        <ReactMarkdown components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}>
          {text}
        </ReactMarkdown>
      </div>
    )
  }
  if (kind === 'html') {
    return <iframe title={doc.name} sandbox="" srcDoc={text} className="h-full w-full bg-white" />
  }
  if (kind === 'svg') {
    return (
      <div className="h-full overflow-auto p-3">
        <img alt={doc.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`} className="max-w-full" />
      </div>
    )
  }
  if (kind === 'csv') {
    return (
      <div className="h-full p-2">
        <CsvTable body={text} delimiter={doc.name.toLowerCase().endsWith('.tsv') ? '\t' : ','} search="" />
      </div>
    )
  }
  return <CodePreview text={text} kind={kind} />
}

function CodePreview({ text, kind }: { text: string; kind: ReturnType<typeof documentKind> }) {
  const [formatted, setFormatted] = useState<{ source: string; text: string } | null>(null)

  useEffect(() => {
    if (kind === 'markdown') return
    let cancelled = false
    // JSON is pretty-printed by the parser; everything else goes through the response formatters.
    const format = async () => {
      if (kind === 'json') return JSON.stringify(JSON.parse(text), null, 2)
      return isFormattable(kind) ? formatResponseBody(text, kind) : null
    }
    void format()
      .catch(() => null)
      .then((result) => {
        if (!cancelled && result !== null) setFormatted({ source: text, text: result })
      })
    return () => {
      cancelled = true
    }
  }, [kind, text])

  const extension = CODE_EXTENSIONS[kind] ?? 'txt'
  return (
    <div className="flex h-full min-h-0 flex-col p-2">
      <RequestCodeEditor
        value={formatted?.source === text ? formatted.text : text}
        languageFile={`document.${extension}`}
        label={extension === 'txt' ? 'Text' : extension.toUpperCase()}
        readOnly
        showCopy
        className="h-full min-h-0"
      />
    </div>
  )
}

function FilePreview({ doc, kind }: { doc: CollectionDocument; kind: 'image' | 'pdf' | 'audio' | 'video' }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!doc.dataBase64) return setUrl(null)
    const next = URL.createObjectURL(new Blob([base64ToBytes(doc.dataBase64) as BlobPart], { type: doc.mimeType }))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [doc.dataBase64, doc.mimeType])

  if (!url) return <Notice>This file has no content to preview.</Notice>
  // The drawer is narrow: hide the thumbnail pane and fit the page to the width.
  if (kind === 'pdf') return <iframe src={`${url}#navpanes=0&view=FitH`} title={doc.name} className="h-full w-full" />
  return (
    <div className="flex h-full items-start justify-center overflow-auto p-3">
      {kind === 'image' && <img src={url} alt={doc.name} className="max-w-full" />}
      {kind === 'audio' && <audio controls src={url} className="w-full" />}
      {kind === 'video' && <video controls src={url} className="max-w-full" />}
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center p-6 text-center text-xs text-muted-foreground">{children}</div>
}
