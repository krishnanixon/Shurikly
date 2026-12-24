import { v4 as uuidv4 } from 'uuid'
import { WORKSPACE_PAYLOAD_MAX_CHARS } from '@shared/lib/workspace-document'
import type { ApiCollection, CollectionDocument } from '../types/api.types'

export const MAX_FILE_BYTES = 15 * 1024 * 1024
/** Images above this are scaled down so they don't fill up the workspace file. */
const MAX_IMAGE_BYTES = 1024 * 1024
const MAX_IMAGE_EDGE = 2000
/** Attachments share the workspace file with everything else; keep room for the rest. */
export const MAX_ATTACHMENT_CHARS = WORKSPACE_PAYLOAD_MAX_CHARS * 0.75

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'json', 'yaml', 'yml', 'xml', 'csv', 'html', 'htm', 'log', 'sql', 'ini', 'env', 'toml'])

export const isImage = (doc: CollectionDocument) => doc.mimeType.startsWith('image/')

export function imageSrc(doc: CollectionDocument): string {
  return doc.text !== undefined
    ? `data:${doc.mimeType};charset=utf-8,${encodeURIComponent(doc.text)}`
    : `data:${doc.mimeType};base64,${doc.dataBase64 ?? ''}`
}

const contentLength = (doc: CollectionDocument) => (doc.text?.length ?? 0) + (doc.dataBase64?.length ?? 0)

export function attachmentChars(collections: ApiCollection[]): number {
  return collections.reduce((sum, c) => sum + (c.documents ?? []).reduce((n, d) => n + contentLength(d), 0), 0)
}

export function fitsInWorkspace(collections: ApiCollection[], added: CollectionDocument[]): boolean {
  return attachmentChars(collections) + added.reduce((n, d) => n + contentLength(d), 0) <= MAX_ATTACHMENT_CHARS
}

function isTextFile(file: File): boolean {
  if (file.type === 'image/svg+xml') return true
  const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
  return file.type.startsWith('text/') || file.type.includes('json') || file.type.includes('xml') || TEXT_EXTENSIONS.has(extension)
}

function readBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** A smaller WebP of a large still image, or the file itself when that wouldn't help. */
async function shrinkImage(file: File): Promise<Blob> {
  if (file.size <= MAX_IMAGE_BYTES || !/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  return blob && blob.size < file.size ? blob : file
}

export async function fileToDocument(file: File): Promise<CollectionDocument> {
  const now = new Date().toISOString()
  const base = { id: uuidv4(), name: file.name, size: file.size, createdAt: now, updatedAt: now }
  if (isTextFile(file)) return { ...base, mimeType: file.type || 'text/plain', text: await file.text() }
  const content = await shrinkImage(file)
  const name = content === file ? file.name : file.name.replace(/\.[^.]*$/, '') + '.webp'
  return { ...base, name, size: content.size, mimeType: content.type || 'application/octet-stream', dataBase64: await readBase64(content) }
}
