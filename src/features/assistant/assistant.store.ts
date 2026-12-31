import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { AssistantMessage } from '@shared/types'
import { collectEnvValues, scrubEnvValues } from '@shared/lib/ai-env-guard'
import { redactText } from '@shared/lib/redact-secrets'
import { useApiStudioStore } from '@/modules/api-studio/stores/apiStudioStore'
import { collectionContext } from './collection-context'
import { responseContext } from './response-context'
import { localReply, type AssistantIntent } from './local-docs'

export interface ChatEntry extends AssistantMessage {
  id: number
  /** Error details sent with the message, shown folded. */
  context?: string
  meta?: string
  failed?: boolean
}

export interface Chat {
  id: string
  title: string
  /** '' for a general chat. */
  collectionId: string
  entries: ChatEntry[]
  updatedAt: number
}

export const MAX_CHATS = 40
const MAX_ENTRIES = 60

interface AssistantState {
  open: boolean
  /** Panel fills the workspace, for longer research sessions. */
  expanded: boolean
  chats: Chat[]
  /** null is a new chat that has no messages yet. */
  activeId: string | null
  /** Collection whose data goes with each question. */
  collectionId: string
  draft: string
  /** Error details waiting to go with the next message; the user can read or remove them first. */
  attachment: string | null
  busyId: string | null
  setOpen: (open: boolean) => void
  setExpanded: (expanded: boolean) => void
  /** Sends a prompt now. With an intent, a reply is generated locally when no AI provider answers. */
  ask: (prompt: string, intent?: AssistantIntent) => Promise<void>
  setDraft: (draft: string) => void
  setAttachment: (attachment: string | null) => void
  setCollectionId: (collectionId: string) => void
  /** Called when the user opens a collection: resume its latest chat, or start a fresh one. */
  followCollection: (collectionId: string) => void
  newChat: () => void
  openChat: (id: string) => void
  deleteChat: (id: string) => void
  deleteAllChats: () => void
  /** Opens the panel with an error attached and a question ready to send. */
  askAbout: (context: string, question: string) => void
  send: (intent?: AssistantIntent) => Promise<void>
  stop: () => void
}

/** Bumped by Stop and by deleting chats so a late reply is dropped. */
let generation = 0

function dropReply(): void {
  generation++
  void window.electronAPI?.ai?.cancelChat?.()
}

/** Chats are saved on disk, so secrets and environment values are removed before they are stored. */
function withoutSecrets(text: string): string {
  const { environments, collections } = useApiStudioStore.getState()
  return redactText(scrubEnvValues(text, collectEnvValues({ environments, collections })))
}

const toMessage = (e: ChatEntry): AssistantMessage => ({
  role: e.role,
  content: e.context ? `${e.content}\n\n--- attached details ---\n${e.context}` : e.content
})

/** The collection's data, plus the request the user has open in it and its last response. */
function reference(collectionId: string): string | undefined {
  const { collections, tabs, activeTabId } = useApiStudioStore.getState()
  const collection = collections.find((c) => c.id === collectionId)
  const tab = tabs.find((t) => t.id === activeTabId && t.collectionId === collectionId)
  const current = tab?.response ? `The user has this request open. Its last run:\n${responseContext(tab.request, tab.response)}` : tab ? `The user has this request open: ${tab.request.method} ${tab.request.name}` : ''
  const data = collection ? collectionContext(collection).text : ''
  return [current, data].filter(Boolean).join('\n\n') || undefined
}

const nextEntryId = (entries: ChatEntry[]) => (entries.at(-1)?.id ?? 0) + 1

const append = (chats: Chat[], chatId: string, entry: ChatEntry): Chat[] =>
  chats.map((c) => (c.id === chatId ? { ...c, entries: [...c.entries, entry].slice(-MAX_ENTRIES), updatedAt: Date.now() } : c))

export const useAssistantStore = create<AssistantState>()(
  persist(
    (set, get) => ({
      open: false,
      expanded: false,
      chats: [],
      activeId: null,
      collectionId: '',
      draft: '',
      attachment: null,
      busyId: null,
      setOpen: (open) => set(open ? { open } : { open, expanded: false }),
      setExpanded: (expanded) => set({ expanded, ...(expanded ? { open: true } : {}) }),
      ask: async (prompt, intent) => {
        if (get().busyId) return
        set({ open: true, draft: prompt })
        await get().send(intent)
      },
      setDraft: (draft) => set({ draft }),
      setAttachment: (attachment) => set({ attachment }),
      setCollectionId: (collectionId) =>
        set((s) => ({ collectionId, chats: s.chats.map((c) => (c.id === s.activeId ? { ...c, collectionId } : c)) })),
      followCollection: (collectionId) => {
        const { chats, activeId } = get()
        if (!collectionId || chats.find((c) => c.id === activeId)?.collectionId === collectionId) {
          if (collectionId) set({ collectionId })
          return
        }
        const latest = chats.filter((c) => c.collectionId === collectionId).sort((a, b) => b.updatedAt - a.updatedAt)[0]
        set({ collectionId, activeId: latest?.id ?? null })
      },
      newChat: () => set({ activeId: null, draft: '', attachment: null }),
      openChat: (id) => {
        const chat = get().chats.find((c) => c.id === id)
        if (chat) set({ activeId: id, collectionId: chat.collectionId })
      },
      deleteChat: (id) => {
        if (get().busyId === id) dropReply()
        set((s) => ({
          chats: s.chats.filter((c) => c.id !== id),
          activeId: s.activeId === id ? null : s.activeId,
          busyId: s.busyId === id ? null : s.busyId
        }))
      },
      deleteAllChats: () => {
        dropReply()
        set({ chats: [], activeId: null, busyId: null })
      },
      askAbout: (context, question) => set({ open: true, attachment: context, draft: question }),
      send: async (intent) => {
        const { draft, attachment, busyId, activeId, chats, collectionId } = get()
        const content = draft.trim()
        if (!content || busyId) return
        const existing = chats.find((c) => c.id === activeId)
        const chat: Chat = existing ?? { id: crypto.randomUUID(), title: withoutSecrets(content).slice(0, 60), collectionId, entries: [], updatedAt: Date.now() }
        const mine: ChatEntry = {
          id: nextEntryId(chat.entries),
          role: 'user',
          content: withoutSecrets(content),
          ...(attachment ? { context: withoutSecrets(attachment) } : {})
        }
        const all = existing ? chats : [chat, ...chats].slice(0, MAX_CHATS)
        set({ chats: append(all, chat.id, mine), activeId: chat.id, draft: '', attachment: null, busyId: chat.id })
        const run = ++generation
        const history = [...chat.entries, mine]
        let reply: ChatEntry
        const id = nextEntryId(history)
        try {
          const api = window.electronAPI?.ai
          if (!api?.chat) throw new Error('Restart Shurikly to use the assistant')
          const result = await api.chat(history.filter((e) => !e.failed).map(toMessage), reference(chat.collectionId))
          if (!result.success || !result.data) throw new Error(result.error ?? 'No answer')
          reply = {
            id,
            role: 'assistant',
            content: withoutSecrets(result.data.text),
            meta: [result.data.provider, result.data.model, result.data.shortened && 'reference shortened to fit']
              .filter((v) => v && v !== 'default')
              .join(' · ')
          }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          const collection = intent ? useApiStudioStore.getState().collections.find((c) => c.id === chat.collectionId) : undefined
          reply =
            intent && collection
              ? { id, role: 'assistant', content: withoutSecrets(localReply(intent, collection, reason)), meta: 'Offline · generated from collection data' }
              : {
                  id,
                  role: 'assistant',
                  content: `${reason}

Without an AI provider you can still use **Write docs** and **Update overview** (built from the collection’s data) and export as PDF, Word or cURL. Set up Claude or another provider in Settings → AI to ask free-form questions.`,
                  failed: true
                }
        }
        if (run === generation) set((s) => ({ chats: append(s.chats, chat.id, reply), busyId: null }))
      },
      stop: () => {
        dropReply()
        set({ busyId: null })
      }
    }),
    {
      name: 'shurikly-assistant-chats',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ chats: s.chats, activeId: s.activeId, collectionId: s.collectionId })
    }
  )
)
