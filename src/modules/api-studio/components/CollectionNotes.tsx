import { useEffect, useState } from 'react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { formatXml } from '@shared/lib/format-xml'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { useSearchTargetStore } from '../stores/searchTargetStore'
import { fitsInWorkspace } from '../services/collectionFiles'
import { NOTE_FORMATS, detectFormat, newNote, noteFields, noteParts, type NoteExt } from '../services/notes'
import type { ApiCollection, CollectionDocument } from '../types/api.types'
import { ConfirmDialog } from './ConfirmDialog'
import { RequestCodeEditor } from './RequestCodeEditor'

/** Quick snippets kept with a collection: payloads, commands, reminders. */
export function CollectionNotes({ collection, title }: { collection: ApiCollection; title: string }) {
  const addDocument = useApiStudioStore((s) => s.addCollectionDocument)
  const updateDocument = useApiStudioStore((s) => s.updateCollectionDocument)
  const deleteDocument = useApiStudioStore((s) => s.deleteCollectionDocument)
  const [openId, setOpenId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<CollectionDocument | null>(null)

  const notes = (collection.documents ?? []).filter((d) => d.note)
  const open = notes.find((d) => d.id === openId)
  const searchDocId = useSearchTargetStore((s) => s.docId)

  useEffect(() => {
    if (!(collection.documents ?? []).some((d) => d.note && d.id === searchDocId)) return
    setOpenId(searchDocId)
    useSearchTargetStore.getState().setDocId(null)
  }, [searchDocId, collection.documents])

  const add = () => {
    const note = newNote()
    addDocument(collection.id, note)
    setOpenId(note.id)
  }

  const save = (note: CollectionDocument, patch: { title?: string; ext?: NoteExt; text?: string }) => {
    const current = noteParts(note.name)
    const before = note.text ?? ''
    const text = patch.text ?? before
    // A paste into an empty plain note picks its own format.
    const detected = !before && current.ext === 'txt' && patch.text ? detectFormat(patch.text) : null
    const grown = text.slice(before.length)
    if (grown && !fitsInWorkspace(useApiStudioStore.getState().collections, [{ ...note, text: grown }])) {
      toast.error('The workspace has no room for a note this large.')
      return
    }
    updateDocument(collection.id, note.id, noteFields(patch.title ?? current.title, patch.ext ?? detected ?? current.ext, text))
  }

  const close = () => {
    // A note that was opened and left blank is not worth keeping.
    if (open && !open.text?.trim() && !noteParts(open.name).title.trim()) deleteDocument(collection.id, open.id)
    setOpenId(null)
  }

  const copy = async (note: CollectionDocument) => {
    try {
      await navigator.clipboard.writeText(note.text ?? '')
      toast.success('Copied')
    } catch {
      toast.error('Copy failed')
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button size="sm" variant="ghost" onClick={add}>
          <Plus className="h-3.5 w-3.5" /> Add note
        </Button>
      </div>

      {notes.length === 0 ? (
        <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
          No notes yet. Keep sample JSON or XML, cURL commands or reminders here.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {notes.map((note) => {
            const { title: name, ext } = noteParts(note.name)
            return (
              <li key={note.id} className="group relative rounded-lg border border-border hover:bg-accent">
                <button
                  type="button"
                  onClick={() => setOpenId(note.id)}
                  className="flex h-32 w-full flex-col gap-2 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <span className="flex w-full items-center gap-2 pr-14">
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                      {ext}
                    </span>
                    <span className="min-w-0 truncate text-xs font-medium">{name || 'Untitled'}</span>
                  </span>
                  <span className="line-clamp-4 w-full whitespace-pre-wrap break-all font-mono text-[11px] text-muted-foreground">
                    {note.text?.slice(0, 300)}
                  </span>
                </button>
                <div className="absolute right-1.5 top-1.5 flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Copy note" onClick={() => void copy(note)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Delete note" onClick={() => setDeleting(note)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(next) => !next && close()}>
        <DialogContent className="flex h-[75vh] max-w-3xl flex-col gap-3">
          <DialogHeader>
            <DialogTitle className="text-sm">Note</DialogTitle>
          </DialogHeader>
          {open && (
            <>
              <div className="flex gap-2">
                <Input
                  value={noteParts(open.name).title}
                  onChange={(e) => save(open, { title: e.target.value })}
                  placeholder="Title"
                  aria-label="Note title"
                  className="h-8 min-w-0 flex-1 text-xs"
                />
                <select
                  value={noteParts(open.name).ext}
                  onChange={(e) => save(open, { ext: e.target.value as NoteExt })}
                  aria-label="Note format"
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                >
                  {NOTE_FORMATS.map((f) => (
                    <option key={f.ext} value={f.ext}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <RequestCodeEditor
                key={`${open.id}:${noteParts(open.name).ext}`}
                value={open.text ?? ''}
                onChange={(text) => save(open, { text })}
                languageFile={`note.${noteParts(open.name).ext}`}
                label={NOTE_FORMATS.find((f) => f.ext === noteParts(open.name).ext)?.label}
                placeholder="Type or paste here. Changes save as you type."
                showFormat={['json', 'xml'].includes(noteParts(open.name).ext)}
                formatText={noteParts(open.name).ext === 'xml' ? formatXml : undefined}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(next) => !next && setDeleting(null)}
        title="Delete note"
        description={`Delete "${deleting ? noteParts(deleting.name).title || 'Untitled' : ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) deleteDocument(collection.id, deleting.id)
          setDeleting(null)
        }}
      />
    </section>
  )
}
