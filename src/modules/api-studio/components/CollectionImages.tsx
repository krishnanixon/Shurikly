import { useRef, useState } from 'react'
import { Download, ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { cn } from '@/shared/lib/utils'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { fileToDocument, fitsInWorkspace, imageSrc, isImage, MAX_FILE_BYTES } from '../services/collectionFiles'
import type { ApiCollection } from '../types/api.types'
import { ConfirmDialog } from './ConfirmDialog'

/** Screenshots and diagrams kept with a collection. Stored as collection documents. */
export function CollectionImages({ collection, title }: { collection: ApiCollection; title: string }) {
  const addDoc = useApiStudioStore((s) => s.addCollectionDocument)
  const deleteDoc = useApiStudioStore((s) => s.deleteCollectionDocument)
  const [openId, setOpenId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const images = (collection.documents ?? []).filter(isImage)
  const open = images.find((d) => d.id === openId)

  async function add(files: File[]) {
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        toast.error(`"${file.name}" is not an image`)
        continue
      }
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`"${file.name}" is larger than 15 MB`)
        continue
      }
      try {
        const doc = await fileToDocument(file)
        if (!fitsInWorkspace(useApiStudioStore.getState().collections, [doc])) {
          toast.error(`No room left for "${file.name}". Remove some attachments first.`)
          continue
        }
        addDoc(collection.id, doc)
      } catch {
        toast.error(`Could not read "${file.name}"`)
      }
    }
  }

  return (
    <section
      className="flex flex-col gap-2"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void add(Array.from(e.dataTransfer.files))
      }}
    >
      <div className="flex min-h-8 items-center justify-between">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
          <ImagePlus className="h-3.5 w-3.5" /> Add images
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            void add(files)
          }}
        />
      </div>

      {images.length === 0 ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cn('rounded-lg border border-dashed border-border p-6 text-xs text-muted-foreground hover:bg-accent', dragging && 'border-ring bg-accent')}
        >
          Drop screenshots or diagrams here, or click to choose
        </button>
      ) : (
        <ul className={cn('grid grid-cols-2 gap-3 rounded-lg sm:grid-cols-4', dragging && 'ring-2 ring-ring')}>
          {images.map((image) => (
            <li key={image.id}>
              <button type="button" onClick={() => setOpenId(image.id)} className="block w-full overflow-hidden rounded-lg border border-border bg-muted text-left hover:border-ring">
                <img src={imageSrc(image)} alt={image.name} loading="lazy" className="h-28 w-full object-cover" />
                <span className="block truncate bg-card px-2 py-1 text-[11px]">{image.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(next) => !next && setOpenId(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{open?.name}</DialogTitle>
          </DialogHeader>
          {open && (
            <>
              <img src={imageSrc(open)} alt={open.name} className="max-h-[65vh] w-full object-contain" />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" asChild>
                  <a href={imageSrc(open)} download={open.name}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDeleteId(open.id)}>
                  <Trash2 className="h-3.5 w-3.5 text-destructive" /> Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(next) => !next && setDeleteId(null)}
        title="Delete this image?"
        description="This cannot be undone."
        onConfirm={() => {
          if (deleteId) deleteDoc(collection.id, deleteId)
          setDeleteId(null)
          setOpenId(null)
        }}
      />
    </section>
  )
}
