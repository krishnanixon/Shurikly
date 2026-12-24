import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/shared/components/ui/dialog'
import { isMacClient } from '@/shared/hooks/useMacWindowChrome'
import { cn } from '@/shared/lib/utils'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { useSearchTargetStore } from '../stores/searchTargetStore'
import { searchWorkspace, type SearchHit } from '../services/globalSearch'
import { METHOD_COLORS } from '../types/api.types'

/** Header search across every collection: requests, folders, documents and notes. */
export function GlobalSearch({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const collections = useApiStudioStore((s) => s.collections)
  const navigate = useNavigate()
  const hits = useMemo(() => (open ? searchWorkspace(collections, query) : []), [open, collections, query])
  const shortcut = isMacClient() ? '⌘K' : 'Ctrl+K'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])
  useEffect(() => {
    document.getElementById(`search-hit-${index}`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const choose = (hit: SearchHit) => {
    const { openRequestTab, openOverview } = useApiStudioStore.getState()
    setOpen(false)
    navigate('/')
    if (hit.kind === 'request') return openRequestTab(hit.collectionId, hit.requestId)
    openOverview(hit.collectionId, hit.kind === 'folder' ? hit.folderId : null)
    if (hit.kind === 'document') useSearchTargetStore.getState().setDocId(hit.docId)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-7 items-center gap-2 rounded-md border border-border bg-background/50 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
          className
        )}
      >
        <Search className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">Search APIs, documents, notes</span>
        <kbd className="shrink-0 font-sans text-[11px]">{shortcut}</kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        {/* Fade only: the default dialog animation ends vertically centred, which pushes this top-anchored box off screen. */}
        <DialogContent hideClose className="top-[12%] flex max-h-[70vh] max-w-xl translate-y-0 flex-col gap-0 overflow-hidden p-0 data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in">
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') setIndex((i) => Math.min(i + 1, hits.length - 1))
                else if (e.key === 'ArrowUp') setIndex((i) => Math.max(i - 1, 0))
                else if (e.key === 'Enter' && hits[index]) choose(hits[index])
                else return
                e.preventDefault()
              }}
              placeholder="Search APIs, documents, notes"
              aria-label="Search APIs, documents and notes"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul className="min-h-0 overflow-auto p-1.5">
            {hits.map((hit, i) => (
              <li key={hit.key}>
                <button
                  id={`search-hit-${i}`}
                  type="button"
                  onClick={() => choose(hit)}
                  onMouseMove={() => setIndex(i)}
                  className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left', i === index && 'bg-accent')}
                >
                  <span
                    className={cn(
                      'w-20 shrink-0 font-mono text-[10px] font-semibold uppercase text-muted-foreground',
                      hit.kind === 'request' && METHOD_COLORS[hit.badge as keyof typeof METHOD_COLORS]
                    )}
                  >
                    {hit.badge}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{hit.title}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{hit.detail}</span>
                  </span>
                </button>
              </li>
            ))}
            {hits.length === 0 && (
              <li className="px-2 py-6 text-center text-xs text-muted-foreground">
                {query.trim() ? 'No matches.' : 'Type a request name, URL, or text from a document or note.'}
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
