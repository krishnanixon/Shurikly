import type { PersistStorage, StateStorage, StorageValue } from 'zustand/middleware'
import { toast } from 'sonner'
import { prepareWorkspacePersistState, sanitizePersistBlob, type WorkspaceLoadResult } from '@shared/lib/workspace-document'

const SAVE_DELAY_MS = 400

let allowSave = false
let timer: ReturnType<typeof setTimeout> | null = null
/** Either a ready string or a thunk that builds it; serializing is deferred to the flush. */
let pending: string | (() => string) | null = null
let revision = 0
let chain: Promise<void> = Promise.resolve()
let lastLoad: WorkspaceLoadResult | null = null
let unloadBound = false

export function consumeWorkspaceLoadMeta(): WorkspaceLoadResult | null {
  const meta = lastLoad
  lastLoad = null
  return meta
}

const SAVE_ERROR_TOAST = 'workspace-save-error'

/** Stays up until a save succeeds: everything since the last good save is lost on quit. */
function reportSaveError(message: string): void {
  toast.error('Your changes are not being saved', {
    id: SAVE_ERROR_TOAST,
    description: message,
    duration: Infinity,
    action: { label: 'Retry', onClick: flushAsync }
  })
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : 'Failed to save workspace')

const materialize = (value: string | (() => string)): string => (typeof value === 'string' ? value : value())

function flushAsync(): void {
  if (pending == null || !allowSave) return
  let value: string
  try {
    value = materialize(pending)
  } catch (error) {
    console.error('Could not serialize workspace', error)
    reportSaveError(errorMessage(error))
    return
  }
  const rev = ++revision
  pending = null
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  const api = window.electronAPI?.workspace
  if (!api) {
    localStorage.setItem('api-studio', value)
    return
  }
  chain = chain
    .catch(() => undefined)
    .then(async () => {
      if (rev !== revision) return
      try {
        const res = await api.save(value)
        if (!res.success) throw new Error(res.error ?? 'Failed to save workspace')
        toast.dismiss(SAVE_ERROR_TOAST)
      } catch (error) {
        console.error('Could not save workspace', error)
        // Keep it for Retry and for the save on quit, unless a newer edit is already waiting.
        if (rev === revision) pending ??= value
        reportSaveError(errorMessage(error))
      }
    })
}

function bindUnloadFlush(): void {
  if (unloadBound || typeof window === 'undefined') return
  unloadBound = true
  window.addEventListener('beforeunload', () => {
    if (!allowSave || pending == null) return
    const value = materialize(pending)
    pending = null
    if (timer) clearTimeout(timer)
    timer = null
    revision += 1
    const api = window.electronAPI?.workspace
    if (api?.saveSync) api.saveSync(value)
    else localStorage.setItem('api-studio', value)
  })
}

type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }

function schedule(value: string | (() => string)): void {
  if (!allowSave) return
  pending = value
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    // Serializing a large workspace is the expensive part: run it when the UI is idle.
    const w = typeof window !== 'undefined' ? (window as IdleWindow) : undefined
    if (w?.requestIdleCallback) w.requestIdleCallback(flushAsync, { timeout: 2000 })
    else flushAsync()
  }, SAVE_DELAY_MS)
}

/** Zustand storage. Disk writes are debounced and flushed on quit. */
export const workspaceStateStorage: StateStorage = {
  async getItem(name) {
    bindUnloadFlush()
    const api = typeof window !== 'undefined' ? window.electronAPI?.workspace : undefined
    if (!api) {
      allowSave = true
      return localStorage.getItem(name)
    }

    const res = await api.load()
    if (!res.success || !res.data) {
      allowSave = false
      throw new Error(res.error ?? 'Failed to load workspace')
    }
    lastLoad = res.data

    if (res.data.payload) {
      allowSave = true
      localStorage.removeItem(name)
      return res.data.payload
    }

    const legacy = localStorage.getItem(name)
    if (legacy) {
      try {
        const sanitized = JSON.stringify(sanitizePersistBlob(JSON.parse(legacy)))
        const saved = await api.save(sanitized)
        if (!saved.success) throw new Error(saved.error ?? 'Failed to migrate workspace')
        localStorage.removeItem(name)
        lastLoad = {
          ...res.data,
          source: 'primary',
          encrypted: saved.data?.encrypted ?? res.data.encrypted
        }
        allowSave = true
        return sanitized
      } catch (error) {
        allowSave = false
        throw error instanceof Error ? error : new Error('Failed to migrate workspace')
      }
    }

    allowSave = true
    return null
  },

  setItem(_name, value) {
    schedule(value)
  },

  removeItem(name) {
    pending = null
    if (typeof localStorage !== 'undefined') localStorage.removeItem(name)
  }
}

/**
 * Object storage for Zustand persist. Unlike createJSONStorage, it does not stringify
 * the whole workspace on every state change: it keeps a reference to the (immutable)
 * state and serializes once, after the debounce, when the UI is idle.
 */
export function createWorkspacePersistStorage<S>(): PersistStorage<S> {
  return {
    async getItem(name) {
      const raw = await workspaceStateStorage.getItem(name)
      return raw ? (JSON.parse(raw) as StorageValue<S>) : null
    },
    setItem(_name, value) {
      schedule(() => JSON.stringify({ ...value, state: prepareWorkspacePersistState(value.state as { history?: never[] }) }))
    },
    removeItem(name) {
      void workspaceStateStorage.removeItem(name)
    }
  }
}
