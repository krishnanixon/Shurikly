import { PRODUCT_NAME } from '@shared/constants/product'
import { downloadBlob } from './download'
import { bytesToBase64 } from './docxWriter'

export type CollectionExportFormat =
  | 'postman'
  | 'openapi'
  | 'native'
  | 'markdown'
  | 'html'
  | 'pdf'
  | 'docx'
  | 'curl'

const FORMAT_META: Record<
  CollectionExportFormat,
  { extension: string; mime: string; filterName: string; dialogTitle: string }
> = {
  postman: {
    extension: 'postman_collection.json',
    mime: 'application/json',
    filterName: 'Postman Collection',
    dialogTitle: 'Export Postman Collection'
  },
  openapi: {
    extension: 'openapi.json',
    mime: 'application/json',
    filterName: 'OpenAPI Spec',
    dialogTitle: 'Export OpenAPI Spec'
  },
  native: {
    extension: 'shurikly.json',
    mime: 'application/json',
    filterName: `${PRODUCT_NAME} Collection`,
    dialogTitle: `Export ${PRODUCT_NAME} Collection`
  },
  markdown: {
    extension: 'md',
    mime: 'text/markdown',
    filterName: 'Markdown',
    dialogTitle: 'Export API Documentation'
  },
  html: {
    extension: 'html',
    mime: 'text/html',
    filterName: 'HTML',
    dialogTitle: 'Export API Documentation'
  },
  pdf: {
    extension: 'pdf',
    mime: 'application/pdf',
    filterName: 'PDF',
    dialogTitle: 'Export API Documentation as PDF'
  },
  docx: {
    extension: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    filterName: 'Word Document',
    dialogTitle: 'Export API Documentation as Word'
  },
  curl: {
    extension: 'sh',
    mime: 'text/x-shellscript',
    filterName: 'Shell Script',
    dialogTitle: 'Export cURL Scripts'
  }
}

function slugify(name: string): string {
  return name.trim().replace(/\s+/g, '-').replace(/[^\w.-]/g, '').toLowerCase() || 'collection'
}

export function collectionExportFileName(name: string, format: CollectionExportFormat = 'postman'): string {
  return `${slugify(name)}.${FORMAT_META[format].extension}`
}

export function collectionExportMime(format: CollectionExportFormat): string {
  return FORMAT_META[format].mime
}

export async function saveCollectionExportFile(
  defaultName: string,
  content: string | Uint8Array,
  format: CollectionExportFormat = 'postman'
): Promise<boolean> {
  const meta = FORMAT_META[format]
  const binary = typeof content !== 'string'
  const ext = meta.extension.includes('.') ? meta.extension.split('.').pop()! : meta.extension

  if (typeof window !== 'undefined' && window.electronAPI?.apiStudio?.exportCollection) {
    const res = await window.electronAPI.apiStudio.exportCollection({
      defaultName,
      content: binary ? bytesToBase64(content) : content,
      title: meta.dialogTitle,
      ...(format === 'pdf' ? { asPdf: true } : {}),
      ...(binary ? { asBase64: true } : {}),
      filters: [
        { name: meta.filterName, extensions: [ext] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    if (!res.success) {
      if (res.error && res.error !== 'Export cancelled') throw new Error(res.error)
      return false
    }
    return true
  }

  if (format === 'pdf' && !binary) {
    // No desktop shell: open the document so the browser's "Save as PDF" print dialog can be used.
    const win = window.open('', '_blank')
    if (!win) throw new Error('Allow pop-ups to export a PDF')
    win.document.write(content as string)
    win.document.close()
    win.focus()
    win.print()
    return true
  }
  downloadBlob(binary ? new Uint8Array(content) : content, defaultName, meta.mime)
  return true
}

/** @deprecated Prefer collectionExportFileName(name, 'postman') */
export function collectionExportFileNameLegacy(name: string): string {
  return collectionExportFileName(name, 'postman')
}

export async function saveCollectionJsonFile(defaultName: string, content: string): Promise<boolean> {
  return saveCollectionExportFile(defaultName, content, 'postman')
}

export const POSTMAN_COLLECTION_FILTER = {
  name: 'Postman Collection',
  extensions: ['json']
} as const
