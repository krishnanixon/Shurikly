import { BookOpen, PanelRightClose } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import type { DrawerCollection } from '../hooks/useDrawerCollection'
import { useDocDrawerStore } from '../stores/docDrawerStore'
import { DocumentPreview } from './DocumentPreview'

export function DocumentDrawer({ collection }: { collection: DrawerCollection }) {
  const docId = useDocDrawerStore((s) => s.docId)
  const selectDoc = useDocDrawerStore((s) => s.selectDoc)
  const setOpen = useDocDrawerStore((s) => s.setOpen)
  const documents = collection.documents ?? []
  const doc = documents.find((d) => d.id === docId) ?? documents[0]
  if (!doc) return null

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col bg-background" aria-label="Document preview">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-2 py-1.5">
        <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <select
          value={doc.id}
          onChange={(e) => selectDoc(e.target.value)}
          aria-label={`Documents in ${collection.name}`}
          className="h-7 min-w-0 flex-1 truncate rounded-md border border-border bg-background px-1.5 text-xs"
        >
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <Button variant="ghost" size="icon" className="h-7 w-7" title="Collapse preview" onClick={() => setOpen(false)}>
          <PanelRightClose className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <DocumentPreview key={doc.id} doc={doc} />
      </div>
    </aside>
  )
}

/** What remains of the drawer while it is collapsed. */
export function DocumentRail() {
  const setOpen = useDocDrawerStore((s) => s.setOpen)
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      title="Show documents"
      className="flex w-7 shrink-0 flex-col items-center gap-2 border-l border-border/60 bg-muted/10 py-2 text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <BookOpen className="h-3.5 w-3.5" />
      <span className="text-[11px] [writing-mode:vertical-rl]">Documents</span>
    </button>
  )
}
