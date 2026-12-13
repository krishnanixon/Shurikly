import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FilePlus, FileText, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { v4 as uuidv4 } from 'uuid'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Textarea } from '@/shared/components/ui/textarea'
import { ScrollArea } from '@/shared/components/ui/scroll-area'
import { EmptyState } from '@/shared/components/ui/empty-state'
import { cn } from '@/shared/lib/utils'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { downloadBlob } from '../services/download'
import type { CollectionDocument } from '../types/api.types'

const MAX_BYTES = 15 * 1024 * 1024
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'json', 'yaml', 'yml', 'xml', 'csv', 'html', 'htm', 'log', 'sql', 'ini', 'env', 'toml'])

function extensionOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i === -1 ? '' : name.slice(i + 1).toLowerCase()
}

function isTextFile(file: File): boolean {
  return file.type.startsWith('text/') || file.type.includes('json') || file.type.includes('xml') || TEXT_EXTENSIONS.has(extensionOf(file.name))
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function base64ToBlob(base64: string, type: string): Blob {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  collectionId: string | null
}

/** Files and notes kept with a collection: upload, read, edit (text) and download in one place. */
export function CollectionDocumentsDialog({ open, onOpenChange, collectionId }: Props) {
  const collection = useApiStudioStore((s) => s.collections.find((c) => c.id === collectionId))
  const addDoc = useApiStudioStore((s) => s.addCollectionDocument)
  const updateDoc = useApiStudioStore((s) => s.updateCollectionDocument)
  const deleteDoc = useApiStudioStore((s) => s.deleteCollectionDocument)
  const documents = useMemo(() => collection?.documents ?? [], [collection?.documents])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const selected = documents.find((d) => d.id === selectedId) ?? null
  const isText = selected?.text !== undefined
  const dirty = isText && draft !== (selected?.text ?? '')

  useEffect(() => {
    if (open) setSelectedId(documents[0]?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    setDraft(selected?.text ?? '')
  }, [selected?.id, selected?.text])

  // PDFs and images preview from a blob URL that is released when the selection changes.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewData = selected?.dataBase64
  const previewMime = selected?.mimeType
  useEffect(() => {
    if (!open || !previewData || !previewMime) return setPreviewUrl(null)
    if (previewMime !== 'application/pdf' && !previewMime.startsWith('image/')) return setPreviewUrl(null)
    const url = URL.createObjectURL(base64ToBlob(previewData, previewMime))
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [open, previewData, previewMime])

  async function handleFiles(files: FileList | null) {
    if (!files || !collectionId) return
    let lastId: string | null = null
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        toast.error(`"${file.name}" is larger than ${formatSize(MAX_BYTES)}`)
        continue
      }
      try {
        const now = new Date().toISOString()
        const base = { id: uuidv4(), name: file.name, size: file.size, createdAt: now, updatedAt: now }
        const doc: CollectionDocument = isTextFile(file)
          ? { ...base, mimeType: file.type || 'text/plain', text: await file.text() }
          : { ...base, mimeType: file.type || 'application/octet-stream', dataBase64: await readBase64(file) }
        addDoc(collectionId, doc)
        lastId = doc.id
      } catch {
        toast.error(`Could not read "${file.name}"`)
      }
    }
    if (lastId) setSelectedId(lastId)
  }

  function createNote() {
    if (!collectionId) return
    const now = new Date().toISOString()
    const doc: CollectionDocument = { id: uuidv4(), name: 'Notes.md', mimeType: 'text/markdown', size: 0, text: '', createdAt: now, updatedAt: now }
    addDoc(collectionId, doc)
    setSelectedId(doc.id)
  }

  function save() {
    if (!collectionId || !selected) return
    updateDoc(collectionId, selected.id, { text: draft, size: new Blob([draft]).size })
    toast.success('Saved')
  }

  function download(doc: CollectionDocument) {
    const content: BlobPart = doc.text !== undefined ? doc.text : base64ToBlob(doc.dataBase64 ?? '', doc.mimeType)
    downloadBlob(content, doc.name, doc.mimeType)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Documents{collection ? ` — ${collection.name}` : ''}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-[220px_1fr] gap-4" style={{ height: 460 }}>
          <div className="flex min-h-0 flex-col rounded-lg border border-border">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-2 py-1.5">
              <span className="text-xs font-medium text-muted-foreground">Files</span>
              <div className="flex">
                <Button variant="ghost" size="icon" className="h-6 w-6" title="New note" onClick={createNote}>
                  <FilePlus className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="icon" className="h-6 w-6" title="Upload files" onClick={() => fileInput.current?.click()}>
                  <Upload className="h-3.5 w-3.5" />
                </Button>
              </div>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files
                  void handleFiles(files).finally(() => {
                    e.target.value = ''
                  })
                }}
              />
            </div>
            <ScrollArea className="min-h-0 flex-1">
              {documents.length === 0 ? (
                <p className="p-3 text-xs text-muted-foreground">Nothing attached yet.</p>
              ) : (
                <div className="space-y-0.5 p-1.5">
                  {documents.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setSelectedId(d.id)}
                      className={cn('flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-xs hover:bg-accent', selectedId === d.id && 'bg-accent')}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">{formatSize(d.size)}</span>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>

          <div className="flex min-h-0 min-w-0 flex-col">
            {selected ? (
              <>
                <div className="mb-2 flex shrink-0 items-center gap-2">
                  <input
                    className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm"
                    value={selected.name}
                    onChange={(e) => collectionId && updateDoc(collectionId, selected.id, { name: e.target.value })}
                    aria-label="File name"
                  />
                  {isText && (
                    <Button size="sm" disabled={!dirty} onClick={save}>
                      Save
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => download(selected)}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Delete"
                    onClick={() => {
                      if (!collectionId) return
                      deleteDoc(collectionId, selected.id)
                      setSelectedId(null)
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
                {isText ? (
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="min-h-0 flex-1 resize-none font-mono text-xs"
                    spellCheck={false}
                  />
                ) : previewUrl ? (
                  selected.mimeType === 'application/pdf' ? (
                    <iframe src={previewUrl} title={selected.name} className="min-h-0 flex-1 rounded-md border border-border" />
                  ) : (
                    <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border p-2">
                      <img src={previewUrl} alt={selected.name} className="max-w-full" />
                    </div>
                  )
                ) : (
                  <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                    No preview for this file type. Use Download to open it.
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title="No document selected"
                description="Upload PDFs, specs or notes so everything for this collection lives in one place."
                action={
                  <Button size="sm" onClick={() => fileInput.current?.click()}>
                    <Upload className="h-3.5 w-3.5" /> Upload files
                  </Button>
                }
              />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
