import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const REMARK_PLUGINS = [remarkGfm]
import { toast } from 'sonner'
import {
  BookOpen,
  ChevronRight,
  Download,
  FileText,
  FileType,
  Folder as FolderIcon,
  FolderPlus,
  Library,
  Loader2,
  Pencil,
  Play,
  Plus,
  Settings2,
  Shield,
  Sparkles,
  Terminal
} from 'lucide-react'
import { formatBytes } from '@shared/lib/response-content'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { cn } from '@/shared/lib/utils'
import { MARKDOWN_CLASS } from '@/shared/lib/markdown-style'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { useAssistantStore } from '@/features/assistant/assistant.store'
import { PROMPTS, type AssistantIntent } from '@/features/assistant/local-docs'
import { quickExportCollection, type QuickExportFormat } from '../services/collectionExport'
import { CollectionExportDialog } from './CollectionExportDialog'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { useSearchTargetStore } from '../stores/searchTargetStore'
import { getChildFolders, getDescendantFolderIds } from '../services/folderTree'
import { METHOD_COLORS, requestProtocolLabel } from '../types/api.types'
import type { ApiCollection } from '../types/api.types'
import { isImage } from '../services/collectionFiles'
import { CollectionImages } from './CollectionImages'
import { CollectionNotes } from './CollectionNotes'
import { CollectionDocumentsDialog } from './CollectionDocumentsDialog'
import { CollectionRunnerDialog } from './CollectionRunnerDialog'
import { DocumentPreview } from './DocumentPreview'
import { NamePromptDialog } from './NamePromptDialog'
import { ParentSettingsDialog, type ParentSettingsTarget } from './ParentSettingsDialog'

const AUTH_LABELS: Record<string, string> = {
  none: 'No auth',
  inherit: 'Inherited from parent',
  bearer: 'Bearer token',
  basic: 'Basic auth',
  'api-key': 'API key',
  oauth2: 'OAuth 2.0'
}

/** Summary of one collection, or of a folder inside it: contents, settings and documents. */
export function CollectionOverview({ collection, folderId }: { collection: ApiCollection; folderId: string | null }) {
  const createRequest = useApiStudioStore((s) => s.createRequest)
  const createFolder = useApiStudioStore((s) => s.createFolder)
  const openRequestTab = useApiStudioStore((s) => s.openRequestTab)
  const openOverview = useApiStudioStore((s) => s.openOverview)
  const updateSettings = useApiStudioStore((s) => s.updateCollectionSettings)
  const [documentsOpen, setDocumentsOpen] = useState(false)
  const [runnerOpen, setRunnerOpen] = useState(false)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [settingsTarget, setSettingsTarget] = useState<ParentSettingsTarget | null>(null)
  const [docId, setDocId] = useState<string | null>(null)
  const [tab, setTab] = useState<OverviewTab>('overview')
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)

  const quickExport = async (format: QuickExportFormat) => {
    setExporting(true)
    try {
      const saved = await quickExportCollection(collection, format)
      if (saved) toast.success(`${collection.name} exported as ${format === 'curl' ? 'cURL' : format.toUpperCase()}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  const folder = collection.folders.find((f) => f.id === folderId)
  const scope = folder ? getDescendantFolderIds(collection.folders, folder.id) : null
  const requests = scope ? collection.requests.filter((r) => r.folderId && scope.has(r.folderId)) : collection.requests
  const folderCount = scope ? scope.size - 1 : collection.folders.length
  const childFolders = getChildFolders(collection.folders, folder?.id ?? null)
  const childRequests = collection.requests.filter((r) => (r.folderId ?? null) === (folder?.id ?? null))
  const documents = (collection.documents ?? []).filter((d) => !isImage(d) && !d.note)
  const notes = (collection.documents ?? []).filter((d) => d.note)
  const images = (collection.documents ?? []).filter((d) => isImage(d) && !d.note)
  const openDoc = documents.find((d) => d.id === docId) ?? (collection.documents ?? []).find((d) => d.id === docId && !d.note)
  const searchDocId = useSearchTargetStore((s) => s.docId)

  // A document picked in global search opens here; notes are picked up by their own section.
  useEffect(() => {
    const target = (collection.documents ?? []).find((d) => d.id === searchDocId)
    if (!target) return
    // Notes open from their own tab, which picks up the search target once mounted.
    if (target.note) return setTab('notes')
    setDocId(target.id)
    useSearchTargetStore.getState().setDocId(null)
  }, [searchDocId, collection.documents])
  const auth = (folder ? folder.auth : collection.auth)?.type ?? (folder ? 'inherit' : 'none')

  const methods = new Map<string, number>()
  for (const request of requests) {
    const method = requestProtocolLabel(request)
    methods.set(method, (methods.get(method) ?? 0) + 1)
  }

  // Ancestors of the shown folder, outermost first.
  const trail = []
  for (let current = folder; current; current = collection.folders.find((f) => f.id === current?.parentId)) {
    trail.unshift(current)
  }

  const authTarget: ParentSettingsTarget = folder
    ? { kind: 'folder', collectionId: collection.id, folderId: folder.id }
    : { kind: 'collection', collectionId: collection.id }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Toolbar: one compact row, like the request URL bar. */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-3 py-1.5">
        {folder ? <FolderIcon className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Library className="h-4 w-4 shrink-0 text-muted-foreground" />}
        <nav className="flex min-w-0 flex-1 items-center gap-1 text-sm" aria-label="Breadcrumb">
          {folder && (
            <>
              <button type="button" className="truncate text-muted-foreground hover:text-foreground" onClick={() => openOverview(collection.id)}>
                {collection.name}
              </button>
              {trail.slice(0, -1).map((f) => (
                <span key={f.id} className="flex min-w-0 items-center gap-1">
                  <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <button type="button" className="truncate text-muted-foreground hover:text-foreground" onClick={() => openOverview(collection.id, f.id)}>
                    {f.name}
                  </button>
                </span>
              ))}
              <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
            </>
          )}
          <h1 className="truncate font-semibold">{folder?.name ?? collection.name}</h1>
        </nav>
        <span className="hidden items-center gap-2 text-[11px] tabular-nums text-muted-foreground md:flex">
          <span>{requests.length} requests</span>
          <span>{folderCount} folders</span>
          <span>{documents.length} docs</span>
        </span>
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => setSettingsTarget(authTarget)} title="Authorization">
          <Shield className="h-3.5 w-3.5" /> {AUTH_LABELS[auth] ?? auth}
        </Button>
        <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
        <Button size="sm" className="h-7 px-2 text-xs" onClick={() => createRequest(collection.id, folder?.id ?? null)}>
          <Plus className="h-3.5 w-3.5" /> Request
        </Button>
        <Button size="icon" variant="ghost" className="h-7 w-7" title="New folder" aria-label="New folder" onClick={() => setNewFolderOpen(true)}>
          <FolderPlus className="h-3.5 w-3.5" />
        </Button>
        <Button size="icon" variant="ghost" className="h-7 w-7" title="Run" aria-label="Run" disabled={requests.length === 0} onClick={() => setRunnerOpen(true)}>
          <Play className="h-3.5 w-3.5" />
        </Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" disabled={exporting}>
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Export
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem className="gap-2 text-xs" onSelect={() => void quickExport('pdf')}>
              <FileText className="h-3.5 w-3.5" /> PDF document
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2 text-xs" onSelect={() => void quickExport('docx')}>
              <FileType className="h-3.5 w-3.5" /> Word document (.docx)
            </DropdownMenuItem>
            <DropdownMenuItem className="gap-2 text-xs" onSelect={() => void quickExport('curl')}>
              <Terminal className="h-3.5 w-3.5" /> cURL script
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2 text-xs" onSelect={() => setExportOpen(true)}>
              <Settings2 className="h-3.5 w-3.5" /> More formats and options…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" title="Ask the assistant to write documentation for this collection" onClick={() => askAssistant(collection.id, 'document')}>
          <Sparkles className="h-3.5 w-3.5" /> AI docs
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as OverviewTab)} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="h-8 w-full shrink-0 justify-start gap-0 rounded-none border-b border-border bg-transparent px-2 py-0">
          {(
            [
              ['overview', 'Overview'],
              ['contents', `Contents${childFolders.length + childRequests.length ? ` (${childFolders.length + childRequests.length})` : ''}`],
              ['notes', `Notes${notes.length ? ` (${notes.length})` : ''}`],
              ['images', `Images${images.length ? ` (${images.length})` : ''}`],
              ['documents', `Documents${documents.length ? ` (${documents.length})` : ''}`]
            ] as const
          ).map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 rounded-none border-b-2 border-transparent px-2.5 text-xs data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="min-h-0 flex-1 overflow-auto">
          <TabsContent value="overview" className="mt-0 p-3">
            <div className="mx-auto flex max-w-4xl flex-col gap-3">
              {!folder && collection.folder?.path && <p className="truncate font-mono text-[11px] text-muted-foreground">{collection.folder.path}</p>}
              {methods.size > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[...methods].map(([method, count]) => (
                    <span key={method} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                      <span className={cn('font-semibold', METHOD_COLORS[method as keyof typeof METHOD_COLORS])}>{method}</span> {count}
                    </span>
                  ))}
                </div>
              )}
              {folder ? (
                <p className="text-xs text-muted-foreground">Folder overviews use the collection description. Open the collection to edit it.</p>
              ) : (
                <DescriptionEditor
                  value={collection.description}
                  onSave={(description) => updateSettings(collection.id, { description })}
                  onAiWrite={() => askAssistant(collection.id, 'overview')}
                />
              )}
            </div>
          </TabsContent>

          <TabsContent value="contents" className="mt-0">
            {childFolders.length === 0 && childRequests.length === 0 ? (
              <p className="p-4 text-xs text-muted-foreground">No requests or folders yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {childFolders.map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => openOverview(collection.id, f.id)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-accent">
                      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
                {childRequests.map((request) => {
                  const method = requestProtocolLabel(request)
                  return (
                    <li key={request.id}>
                      <button type="button" onClick={() => openRequestTab(collection.id, request.id)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-accent">
                        <span className={cn('w-10 shrink-0 font-mono text-[10px] font-semibold', METHOD_COLORS[method])}>{method}</span>
                        <span className="shrink-0 font-medium">{request.name}</span>
                        <span className="min-w-0 flex-1 truncate text-right font-mono text-[11px] text-muted-foreground">{request.url}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </TabsContent>

          <TabsContent value="notes" className="mt-0 p-3">
            <CollectionNotes collection={collection} title={folder ? 'Collection notes' : 'Notes'} />
          </TabsContent>

          <TabsContent value="images" className="mt-0 p-3">
            <CollectionImages collection={collection} title={folder ? 'Collection images' : 'Images'} />
          </TabsContent>

          <TabsContent value="documents" className="mt-0 p-3">
            <div className="mb-2 flex items-center justify-end">
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setDocumentsOpen(true)}>
                <BookOpen className="h-3.5 w-3.5" /> Add or manage
              </Button>
            </div>
            {documents.length === 0 ? (
              <p className="text-xs text-muted-foreground">No documents attached to this collection yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {documents.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setDocId(d.id)} title={d.name} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-accent">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                      <span className="shrink-0 rounded bg-muted px-1 font-mono text-[10px] uppercase text-muted-foreground">{d.name.includes('.') ? d.name.split('.').pop() : 'file'}</span>
                      <span className="w-28 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                        {formatBytes(d.size)} · {new Date(d.updatedAt).toLocaleDateString()}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </div>
      </Tabs>

      <Dialog open={Boolean(openDoc)} onOpenChange={(open) => !open && setDocId(null)}>
        <DialogContent className="flex h-[85vh] max-w-4xl flex-col gap-3">
          <DialogHeader>
            <DialogTitle className="truncate pr-8 text-sm">{openDoc?.name}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border">
            {openDoc && <DocumentPreview key={`${openDoc.id}:${openDoc.updatedAt}`} doc={openDoc} />}
          </div>
        </DialogContent>
      </Dialog>
      <CollectionExportDialog open={exportOpen} onOpenChange={setExportOpen} collection={exportOpen ? collection : null} />
      <CollectionDocumentsDialog open={documentsOpen} onOpenChange={setDocumentsOpen} collectionId={collection.id} />
      <ParentSettingsDialog target={settingsTarget} onOpenChange={(open) => !open && setSettingsTarget(null)} />
      <NamePromptDialog
        open={newFolderOpen}
        onOpenChange={setNewFolderOpen}
        title="New Folder"
        initialValue=""
        confirmLabel="Create"
        onSubmit={(name) => {
          createFolder(collection.id, name, folder?.id ?? null)
          setNewFolderOpen(false)
        }}
      />
      {runnerOpen && (
        <CollectionRunnerDialog
          open
          onOpenChange={setRunnerOpen}
          collectionId={collection.id}
          folderId={folder?.id ?? null}
          collectionName={collection.name}
          scopeLabel={folder?.name ?? 'Entire collection'}
        />
      )}
    </div>
  )
}


type OverviewTab = 'overview' | 'contents' | 'notes' | 'images' | 'documents'

/** Opens the assistant on this collection in a new chat and sends a quick action. Works offline too. */
function askAssistant(collectionId: string, intent: AssistantIntent) {
  const assistant = useAssistantStore.getState()
  if (assistant.busyId) return void toast.message('The assistant is still answering')
  assistant.newChat()
  assistant.setCollectionId(collectionId)
  void assistant.ask(PROMPTS[intent], intent)
}

/** The collection description, shown as Markdown with an inline editor. */
function DescriptionEditor({ value, onSave, onAiWrite }: { value: string; onSave: (value: string) => void; onAiWrite: () => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])
  return (
    <section className="rounded-lg border border-border">
      <div className="flex items-center gap-1 border-b border-border px-3 py-1">
        <h2 className="flex-1 text-xs font-semibold">Description</h2>
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-[11px]" onClick={onAiWrite}>
          <Sparkles className="h-3 w-3" /> Write with AI
        </Button>
        {editing ? (
          <>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={() => {
                if (draft !== value) onSave(draft)
                setEditing(false)
              }}
            >
              Save
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-[11px]" onClick={() => setEditing(true)}>
            <Pencil className="h-3 w-3" /> Edit
          </Button>
        )}
      </div>
      {editing ? (
        <Textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false)
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              if (draft !== value) onSave(draft)
              setEditing(false)
            }
          }}
          placeholder="Describe what this collection is for… Markdown is supported."
          aria-label="Collection description"
          className="min-h-[220px] rounded-none border-0 font-mono text-xs focus-visible:ring-0"
        />
      ) : value.trim() ? (
        <div className={cn(MARKDOWN_CLASS, 'max-h-[60vh] overflow-auto px-3 py-2')}>
          <ReactMarkdown remarkPlugins={REMARK_PLUGINS} disallowedElements={['img']}>{value}</ReactMarkdown>
        </div>
      ) : (
        <button type="button" className="w-full px-3 py-6 text-center text-xs text-muted-foreground hover:bg-accent/40" onClick={() => setEditing(true)}>
          No description yet. Click to write one, or use Write with AI.
        </button>
      )}
    </section>
  )
}
