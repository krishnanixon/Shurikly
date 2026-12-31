import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const REMARK_PLUGINS = [remarkGfm]
import {
  ArrowUp,
  Check,
  Copy,
  FileText,
  FileType,
  History,
  Maximize2,
  Minimize2,
  NotebookPen,
  Paperclip,
  Play,
  Plus,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import type { ApiRequest, HttpMethod } from '@shared/types/api-studio'
import type { AIProviderId, CloudProviderId } from '@shared/types'
import { CLOUD_PROVIDER_IDS } from '@shared/lib/ai-routing'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { cn } from '@/shared/lib/utils'
import { MARKDOWN_CLASS } from '@/shared/lib/markdown-style'
import { writeClipboardText } from '@/shared/lib/clipboard'
import { useAIStore } from '@/features/ai/stores/ai.store'
import { useApiStudioStore } from '@/modules/api-studio/stores/apiStudioStore'
import { quickExportCollection } from '@/modules/api-studio/services/collectionExport'
import { noteFields } from '@/modules/api-studio/services/notes'
import { useAssistantStore, type ChatEntry } from './assistant.store'
import { checkApi, currentCollectionId, updateOverview } from './actions'
import { collectionContext } from './collection-context'
import { PROMPTS, type AssistantIntent } from './local-docs'
import { requestFromInput, splitReply, toApiRequest } from './suggested-request'

const PROVIDER_LABEL: Record<CloudProviderId | 'ollama', string> = {
  'claude-code': 'Claude Code',
  openai: 'OpenAI',
  anthropic: 'Claude (API)',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  openrouter: 'OpenRouter',
  ollama: 'Ollama (local)'
}
const PROVIDERS: (CloudProviderId | 'ollama')[] = ['claude-code', ...CLOUD_PROVIDER_IDS.filter((id) => id !== 'claude-code'), 'ollama']
const CHIP_SELECT =
  'h-6 max-w-[11rem] min-w-0 truncate rounded-md border-0 bg-muted/70 px-1.5 text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring'

/** Adds a request to the open collection (or the first one, creating it if needed) and opens it. */
function useAddRequest() {
  const navigate = useNavigate()
  return (request: ApiRequest) => {
    const store = useApiStudioStore.getState()
    const active = store.tabs.find((t) => t.id === store.activeTabId)?.collectionId
    const target = store.collections.find((c) => c.id === active) ?? store.collections[0] ?? store.createCollection('My APIs')
    store.addRequestsToCollection(target.id, [request])
    const added = useApiStudioStore.getState().collections.find((c) => c.id === target.id)?.requests.at(-1)
    if (added) useApiStudioStore.getState().openRequestTab(target.id, added.id)
    navigate('/')
    toast.success(`Added to ${target.name}`)
  }
}

function ProviderSelect() {
  const config = useAIStore((s) => s.config)
  const providers = useAIStore((s) => s.providers)
  const loadStatus = useAIStore((s) => s.loadStatus)
  const setConfig = useAIStore((s) => s.setConfig)
  useEffect(() => {
    void loadStatus()
  }, [loadStatus])
  if (!config) return null
  const primary = config.mode === 'ollama' ? 'ollama' : config.cloudProvider
  const status = (id: AIProviderId) => providers.find((p) => p.id === id)
  return (
    <select
      aria-label="AI provider"
      title="AI provider"
      className={CHIP_SELECT}
      value={primary}
      onChange={(e) => {
        const id = e.target.value as CloudProviderId | 'ollama'
        void setConfig(id === 'ollama' ? { mode: 'ollama' } : { mode: 'openai', cloudProvider: id })
      }}
    >
      {PROVIDERS.map((id) => (
        <option key={id} value={id}>
          {PROVIDER_LABEL[id]}
          {status(id)?.configured === false ? ' (not set up)' : ''}
        </option>
      ))}
    </select>
  )
}

function CollectionSelect() {
  const collections = useApiStudioStore((s) => s.collections)
  const collectionId = useAssistantStore((s) => s.collectionId)
  const setCollectionId = useAssistantStore((s) => s.setCollectionId)
  const chosen = collections.find((c) => c.id === collectionId)
  return (
    <select
      aria-label="Collection to ask about"
      title="The collection, its documents and the open request’s last response are sent with each question. Saved environment values are replaced with their names."
      className={CHIP_SELECT}
      value={chosen ? collectionId : ''}
      onChange={(e) => setCollectionId(e.target.value)}
    >
      <option value="">General question</option>
      {collections.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
}

/** What will be sent; computed only when the chosen collection changes. */
function ContextNote() {
  const collectionId = useAssistantStore((s) => s.collectionId)
  const chosen = useApiStudioStore((s) => s.collections.find((c) => c.id === collectionId))
  const summary = useMemo(() => (chosen ? collectionContext(chosen) : null), [chosen])
  if (!summary) return null
  return (
    <p className="truncate px-1 text-[10px] text-muted-foreground" title={summary.unread.length ? `Not read: ${summary.unread.join(', ')}` : undefined}>
      Uses {summary.requests} requests · {summary.documents} documents{summary.truncated ? ' · long content cut' : ''}
      {summary.unread.length > 0 ? ` · ${summary.unread.length} unreadable` : ''}
    </p>
  )
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      aria-label="Copy"
      title="Copy"
      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={() => {
        void writeClipboardText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
    >
      {done ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
    </button>
  )
}

function ActionCard({ title, icon, children, preview }: { title: string; icon: ReactNode; children: ReactNode; preview?: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center gap-1.5 border-b border-border bg-muted/40 px-2.5 py-1.5 text-[11px] font-medium">
        {icon}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {preview && <CopyButton text={preview} />}
      </div>
      {preview && (
        <details className="group border-b border-border">
          <summary className="cursor-pointer select-none px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground">Preview</summary>
          <div className={cn(MARKDOWN_CLASS, 'max-h-80 overflow-auto px-2.5 pb-2 text-[12px]')}>
            <ReactMarkdown remarkPlugins={REMARK_PLUGINS} disallowedElements={['img']}>{preview}</ReactMarkdown>
          </div>
        </details>
      )}
      <div className="flex flex-wrap gap-1 p-1.5">{children}</div>
    </div>
  )
}

const ACTION = 'h-6 gap-1 px-2 text-[11px]'

function DocumentActions({ markdown, collectionId }: { markdown: string; collectionId: string }) {
  const navigate = useNavigate()
  const collection = useApiStudioStore((s) => s.collections.find((c) => c.id === collectionId))
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() || 'API documentation'
  const exportAs = async (format: 'pdf' | 'docx') => {
    if (!collection) return void toast.error('Choose a collection first')
    try {
      if (await quickExportCollection(collection, format, markdown)) toast.success(`Saved as ${format === 'pdf' ? 'PDF' : 'Word'}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed')
    }
  }
  return (
    <ActionCard title={title} icon={<FileText className="h-3.5 w-3.5" />} preview={markdown}>
      <Button
        size="sm"
        variant="outline"
        className={ACTION}
        disabled={!collection}
        onClick={() => {
          if (!collection) return
          const now = new Date().toISOString()
          useApiStudioStore.getState().addCollectionDocument(collection.id, {
            id: crypto.randomUUID(),
            note: true,
            createdAt: now,
            updatedAt: now,
            ...noteFields(title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'API documentation', 'md', markdown)
          })
          useApiStudioStore.getState().openOverview(collection.id)
          navigate('/')
          toast.success(`Saved to ${collection.name} notes`)
        }}
      >
        <NotebookPen className="h-3 w-3" /> Save to collection
      </Button>
      <Button size="sm" variant="outline" className={ACTION} disabled={!collection} onClick={() => void exportAs('pdf')}>
        <FileText className="h-3 w-3" /> PDF
      </Button>
      <Button size="sm" variant="outline" className={ACTION} disabled={!collection} onClick={() => void exportAs('docx')}>
        <FileType className="h-3 w-3" /> Word
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={ACTION}
        disabled={!collection}
        onClick={() => {
          navigate('/')
          updateOverview(collectionId, markdown)
        }}
      >
        Use as overview
      </Button>
    </ActionCard>
  )
}

const Bubble = memo(function Bubble({ entry, collectionId }: { entry: ChatEntry; collectionId: string }) {
  const add = useAddRequest()
  const navigate = useNavigate()
  const parts = useMemo(() => (entry.role === 'assistant' ? splitReply(entry.content) : []), [entry.role, entry.content])
  if (entry.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-3 py-2 text-[13px]">
          <p className="whitespace-pre-wrap break-words">{entry.content}</p>
          {entry.context && (
            <details className="mt-1 text-[11px] text-muted-foreground">
              <summary className="cursor-pointer">Attached details</summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono">{entry.context}</pre>
            </details>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="group flex gap-2.5">
      <div className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full', entry.failed ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary')}>
        <Sparkles className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {parts.map((part, i) =>
          part.kind === 'text' ? (
            // Images would make the app fetch a URL the model chose, so they are not rendered.
            <div key={i} className={cn(MARKDOWN_CLASS, entry.failed && 'text-destructive')}>
              <ReactMarkdown remarkPlugins={REMARK_PLUGINS} disallowedElements={['img']} components={{ a: ({ children }) => <span className="underline">{children}</span> }}>
                {part.text}
              </ReactMarkdown>
            </div>
          ) : part.kind === 'overview' ? (
            <ActionCard key={i} title="New collection overview" icon={<NotebookPen className="h-3.5 w-3.5" />} preview={part.markdown}>
              <Button
                size="sm"
                variant="outline"
                className={ACTION}
                disabled={!collectionId}
                onClick={() => {
                  navigate('/')
                  updateOverview(collectionId, part.markdown)
                }}
              >
                <Check className="h-3 w-3" /> Update overview
              </Button>
            </ActionCard>
          ) : part.kind === 'document' ? (
            <DocumentActions key={i} markdown={part.markdown} collectionId={collectionId} />
          ) : part.kind === 'check' ? (
            <ActionCard key={i} title={`${part.target.method ?? ''} ${part.target.name}`.trim()} icon={<Play className="h-3.5 w-3.5" />}>
              <Button
                size="sm"
                variant="outline"
                className={ACTION}
                disabled={!collectionId}
                onClick={() => {
                  navigate('/')
                  void checkApi(collectionId, part.target)
                }}
              >
                Run and check
              </Button>
            </ActionCard>
          ) : (
            <ActionCard key={i} title={`${String(part.request.method ?? 'GET')} ${String(part.request.url)}`} icon={<Plus className="h-3.5 w-3.5" />}>
              <Button size="sm" variant="outline" className={ACTION} onClick={() => add(toApiRequest(part.request))}>
                <Plus className="h-3 w-3" /> Add API
              </Button>
            </ActionCard>
          )
        )}
        <div className="flex h-5 items-center gap-1 text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
          <CopyButton text={entry.content} />
          {entry.meta && <span>{entry.meta}</span>}
        </div>
      </div>
    </div>
  )
})

function AddApiForm({ onClose }: { onClose: () => void }) {
  const add = useAddRequest()
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [input, setInput] = useState('')
  return (
    <form
      className="mb-1.5 flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!input.trim()) return
        try {
          add(requestFromInput(input, method))
          onClose()
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Could not add the API')
        }
      }}
    >
      <select aria-label="Method" className="h-7 rounded-md border border-input bg-background px-1 text-xs" value={method} onChange={(e) => setMethod(e.target.value as HttpMethod)}>
        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <Input autoFocus className="h-7 flex-1 text-xs" placeholder="URL or cURL command" value={input} onChange={(e) => setInput(e.target.value)} />
      <Button type="submit" size="sm" className="h-7 text-xs">
        Add
      </Button>
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="Cancel" onClick={onClose}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </form>
  )
}

function HistoryList({ onClose }: { onClose: () => void }) {
  const chats = useAssistantStore((s) => s.chats)
  const activeId = useAssistantStore((s) => s.activeId)
  const collections = useApiStudioStore((s) => s.collections)
  const sorted = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt), [chats])
  const { openChat, deleteChat, deleteAllChats } = useAssistantStore.getState()
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      {sorted.length === 0 && <p className="mt-8 text-center text-xs text-muted-foreground">No saved chats yet.</p>}
      {sorted.map((chat) => (
        <div key={chat.id} className={cn('group flex items-center gap-1 rounded-md hover:bg-accent', chat.id === activeId && 'bg-accent')}>
          <button
            type="button"
            className="min-w-0 flex-1 px-2 py-1.5 text-left"
            onClick={() => {
              openChat(chat.id)
              onClose()
            }}
          >
            <span className="block truncate text-[13px]">{chat.title}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {collections.find((c) => c.id === chat.collectionId)?.name ?? 'General'} · {new Date(chat.updatedAt).toLocaleDateString()}
            </span>
          </button>
          <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100" aria-label={`Delete chat ${chat.title}`} onClick={() => deleteChat(chat.id)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      {sorted.length > 1 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 h-7 w-full text-xs text-destructive"
          onClick={() => {
            if (window.confirm('Delete all saved chats? This cannot be undone.')) deleteAllChats()
          }}
        >
          Delete all chats
        </Button>
      )}
    </div>
  )
}

function EmptyState() {
  const collectionId = useAssistantStore((s) => s.collectionId)
  const busy = useAssistantStore((s) => s.busyId !== null)
  const name = useApiStudioStore((s) => s.collections.find((c) => c.id === collectionId)?.name)
  const hasTab = useApiStudioStore((s) => Boolean(s.activeTabId))
  const ask = (prompt: string, intent?: AssistantIntent) => void useAssistantStore.getState().ask(prompt, intent)
  const suggestions: { label: string; hint: string; run: () => void; show: boolean }[] = [
    { label: 'Summarize', hint: 'What this API does', run: () => ask(PROMPTS.summary), show: Boolean(name) },
    { label: 'Write API docs', hint: 'Save, or export PDF / Word', run: () => ask(PROMPTS.document, 'document'), show: Boolean(name) },
    { label: 'Update overview', hint: 'Refresh the description', run: () => ask(PROMPTS.overview, 'overview'), show: Boolean(name) },
    { label: 'Explain auth', hint: 'What to set up', run: () => ask(PROMPTS.auth), show: Boolean(name) },
    { label: 'Check errors', hint: 'Open request and gaps', run: () => ask(PROMPTS.errors), show: hasTab || Boolean(name) }
  ]
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-2 py-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-medium">{name ? `Ask about ${name}` : 'Ask about your APIs'}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {name ? 'Answers use its requests and attached documents.' : 'Pick a collection below to ask about its APIs and documents.'} Saved environment values are replaced with their names.
        </p>
      </div>
      <div className="grid w-full max-w-md grid-cols-2 gap-1.5">
        {suggestions
          .filter((s) => s.show)
          .map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={busy}
              onClick={s.run}
              className="rounded-lg border border-border px-2.5 py-2 text-left transition-colors hover:bg-accent disabled:opacity-50"
            >
              <span className="block text-xs font-medium">{s.label}</span>
              <span className="block text-[10px] text-muted-foreground">{s.hint}</span>
            </button>
          ))}
      </div>
    </div>
  )
}

function Thinking() {
  return (
    <div className="flex items-center gap-2.5" aria-label="Thinking">
      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="h-3.5 w-3.5 animate-pulse" />
      </div>
      <span className="flex gap-1">
        {[0, 150, 300].map((d) => (
          <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d}ms` }} />
        ))}
      </span>
    </div>
  )
}

function Composer({ expanded }: { expanded: boolean }) {
  const draft = useAssistantStore((s) => s.draft)
  const attachment = useAssistantStore((s) => s.attachment)
  const busy = useAssistantStore((s) => s.busyId !== null)
  const { setDraft, setAttachment, send, stop } = useAssistantStore.getState()
  const [adding, setAdding] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  // Grow with the text up to a limit, without re-measuring on every render.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, expanded ? 240 : 160)}px`
  }, [draft, expanded])
  return (
    <div className={cn('shrink-0 px-3 pb-3 pt-1', expanded && 'mx-auto w-full max-w-3xl')}>
      {adding && <AddApiForm onClose={() => setAdding(false)} />}
      {attachment && (
        <div className="mb-1.5 flex items-start gap-1.5 rounded-lg border border-border bg-muted/50 px-2 py-1 text-[11px]">
          <Paperclip className="mt-0.5 h-3 w-3 shrink-0" />
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer">Error details attached</summary>
            <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono">{attachment}</pre>
          </details>
          <button type="button" aria-label="Remove attached details" onClick={() => setAttachment(null)}>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      <div className="rounded-xl border border-input bg-background shadow-sm focus-within:border-ring/60 focus-within:ring-1 focus-within:ring-ring/30">
        <textarea
          ref={box}
          aria-label="Message"
          rows={1}
          className="block max-h-60 w-full resize-none bg-transparent px-3 pb-1 pt-2.5 text-[13px] outline-none placeholder:text-muted-foreground"
          placeholder="Ask about your APIs, documents or an error…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            void send()
          }}
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5">
          <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 rounded-md" aria-label="Add API" title="Add an API from a URL or cURL" onClick={() => setAdding((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <CollectionSelect />
          <ProviderSelect />
          <span className="flex-1" />
          {busy ? (
            <Button size="icon" className="h-7 w-7 shrink-0 rounded-lg" aria-label="Stop" title="Stop" onClick={stop}>
              <Square className="h-3 w-3" />
            </Button>
          ) : (
            <Button size="icon" className="h-7 w-7 shrink-0 rounded-lg" aria-label="Send" title="Send (Enter)" disabled={!draft.trim()} onClick={() => void send()}>
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
      <ContextNote />
    </div>
  )
}

const WIDTH_KEY = 'shurikly-assistant-width'

export function AssistantPanel() {
  const chats = useAssistantStore((s) => s.chats)
  const activeId = useAssistantStore((s) => s.activeId)
  const collectionId = useAssistantStore((s) => s.collectionId)
  const busyId = useAssistantStore((s) => s.busyId)
  const expanded = useAssistantStore((s) => s.expanded)
  const { setOpen, setExpanded, newChat, followCollection } = useAssistantStore.getState()
  const [history, setHistory] = useState(false)
  const [width, setWidth] = useState(() => Number(localStorage.getItem(WIDTH_KEY)) || 400)
  const scroller = useRef<HTMLDivElement>(null)
  const opened = useApiStudioStore(currentCollectionId)
  useEffect(() => {
    followCollection(opened)
  }, [opened, followCollection])
  const chat = chats.find((c) => c.id === activeId)
  const entries = chat?.entries ?? []
  const busy = busyId !== null
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [activeId, entries.length, busy, history])
  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded, setExpanded])

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = width
    let next = startWidth
    const move = (ev: PointerEvent) => {
      next = Math.min(Math.max(320, startWidth + startX - ev.clientX), Math.round(window.innerWidth * 0.6))
      setWidth(next)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      localStorage.setItem(WIDTH_KEY, String(next))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const icon = 'h-7 w-7 text-muted-foreground hover:text-foreground'
  return (
    <aside
      aria-label="Assistant"
      style={expanded ? undefined : { width }}
      className={cn('relative flex shrink-0 flex-col bg-background', expanded ? 'absolute inset-0 z-30' : 'max-w-[60vw] border-l border-border')}
    >
      {!expanded && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize assistant"
          onPointerDown={startResize}
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize hover:bg-primary/20"
        />
      )}
      <header className="flex h-10 shrink-0 items-center gap-0.5 border-b border-border px-2">
        <Sparkles className="ml-1 mr-1.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium">{history ? 'Chat history' : (chat?.title ?? 'Assistant')}</h2>
        <Button
          size="icon"
          variant="ghost"
          className={icon}
          aria-label="New chat"
          title="New chat"
          onClick={() => {
            newChat()
            setHistory(false)
          }}
        >
          <SquarePen className="h-3.5 w-3.5" />
        </Button>
        <Button size="icon" variant="ghost" className={cn(icon, history && 'bg-accent text-foreground')} aria-label="Chat history" title="Chat history" aria-pressed={history} onClick={() => setHistory((v) => !v)}>
          <History className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className={icon}
          aria-label={expanded ? 'Exit full screen' : 'Full screen'}
          title={expanded ? 'Exit full screen (Esc)' : 'Full screen'}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </Button>
        <Button size="icon" variant="ghost" className={icon} aria-label="Close assistant" title="Close" onClick={() => setOpen(false)}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </header>
      {history ? (
        <HistoryList onClose={() => setHistory(false)} />
      ) : (
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          <div className={cn('flex min-h-full flex-col gap-4 p-3', expanded && 'mx-auto max-w-3xl px-4 py-6')}>
            {entries.length === 0 && !busy ? <EmptyState /> : entries.map((entry) => <Bubble key={entry.id} entry={entry} collectionId={chat?.collectionId ?? collectionId} />)}
            {busyId === activeId && busy && <Thinking />}
          </div>
        </div>
      )}
      <Composer expanded={expanded} />
    </aside>
  )
}
