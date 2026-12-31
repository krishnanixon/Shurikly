/** @vitest-environment happy-dom */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionFiles } from '@shared/lib/collection-files'
import { readCollectionDirectory, writeCollectionDirectory } from '@shared/lib/collection-files/node'

const root = mkdtempSync(join(tmpdir(), 'shurikly-sync-'))
let nextPick: string | null = null
let changed: ((change: { path: string; files: CollectionFiles }) => void) | null = null

const ok = <T>(data?: T) => ({ success: true as const, data })

;(window as unknown as { electronAPI: unknown }).electronAPI = {
  workspace: {
    load: async () => ok({ payload: null, source: 'none', restored: false, encrypted: true }),
    save: async () => ok({ encrypted: true }),
    saveSync: () => ok({ encrypted: true })
  },
  collectionFolders: {
    pick: async () => ok(nextPick),
    read: async (path: string) => {
      try {
        return ok(await readCollectionDirectory(path))
      } catch (error) {
        return { success: false as const, error: (error as Error).message }
      }
    },
    write: async (input: { path: string; files: CollectionFiles; protectedPaths?: string[]; createIfMissing?: CollectionFiles }) =>
      ok(await writeCollectionDirectory(input.path, input.files, input)),
    watch: async () => ok(),
    unwatch: async () => ok(),
    forget: async () => ok(),
    reveal: async () => ok(),
    onChanged: (callback: typeof changed) => {
      changed = callback
      return () => (changed = null)
    }
  }
}

const { useApiStudioStore } = await import('@/modules/api-studio/stores/apiStudioStore')
const sync = await import('@/modules/api-studio/services/collectionFolderSync')

async function pushDiskChange(path: string): Promise<void> {
  const { files } = await readCollectionDirectory(path)
  changed?.({ path, files })
}

describe('collection folder live sync', () => {
  let stop: () => void
  let collectionId = ''
  const folder = join(root, 'orders')

  beforeAll(async () => {
    await vi.waitFor(() => expect(useApiStudioStore.persist.hasHydrated()).toBe(true))
    stop = sync.startCollectionFolderSync()
    const store = useApiStudioStore.getState()
    const collection = store.createCollection('Orders API')
    collectionId = collection.id
    store.createRequest(collectionId)
    const requestId = useApiStudioStore.getState().collections[0].requests[0].id
    useApiStudioStore.setState((state) => ({
      collections: state.collections.map((c) => ({
        ...c,
        auth: { type: 'bearer', bearerToken: 'sk_live_local_only' },
        requests: c.requests.map((r) => (r.id === requestId ? { ...r, name: 'List orders', url: '{{baseUrl}}/orders' } : r))
      }))
    }))
    useApiStudioStore.setState({ tabs: [] })
    store.openRequestTab(collectionId, requestId)
    const env = store.createEnvironment('Local')
    store.updateEnvironmentVariables(env.id, [
      { id: 'a', key: 'baseUrl', value: 'http://localhost:3000', enabled: true },
      { id: 'b', key: 'password', value: 'local-password', enabled: true }
    ])
    store.setEnvironmentCollection(env.id, collectionId)
  })

  afterAll(() => {
    stop?.()
    rmSync(root, { recursive: true, force: true })
  })

  it('saves an existing collection to a folder without secrets', async () => {
    nextPick = folder
    expect(await sync.saveCollectionToFolder(collectionId)).toBe(folder)
    const { files } = await readCollectionDirectory(folder)
    expect(Object.keys(files).sort()).toEqual(['environments/local.yaml', 'list-orders.request.yaml', 'shurikly.collection.yaml'])
    const all = Object.values(files).join('\n')
    expect(all).not.toContain('sk_live_local_only')
    expect(all).not.toContain('local-password')
    expect(readFileSync(join(folder, 'README.md'), 'utf8')).toContain('Secrets are not stored here')
    expect(useApiStudioStore.getState().collections[0].folder).toEqual({ path: folder })
  })

  it('writes local edits to disk after a short delay', async () => {
    const tabId = useApiStudioStore.getState().tabs[0].id
    useApiStudioStore.getState().updateDraft(tabId, { url: '{{baseUrl}}/orders?limit=10' })
    useApiStudioStore.getState().saveTab(tabId)
    await vi.waitFor(
      () => expect(readFileSync(join(folder, 'list-orders.request.yaml'), 'utf8')).toContain('/orders?limit=10'),
      { timeout: 3000 }
    )
  })

  it('reloads external edits and keeps unsaved tab drafts', async () => {
    const tabId = useApiStudioStore.getState().tabs[0].id
    useApiStudioStore.getState().updateDraft(tabId, { url: 'draft-not-saved' })
    const path = join(folder, 'list-orders.request.yaml')
    writeFileSync(path, readFileSync(path, 'utf8').replace('List orders', 'List all orders'))
    await pushDiskChange(folder)
    const state = useApiStudioStore.getState()
    expect(state.collections[0].requests[0].name).toBe('List all orders')
    expect(state.collections[0].auth?.bearerToken).toBe('sk_live_local_only')
    expect(state.environments[0].variables[1].value).toBe('local-password')
    expect(state.tabs[0].request.url).toBe('draft-not-saved')
    expect(state.tabs[0].dirty).toBe(true)
  })

  it('asks before replacing unsaved collection changes, and changes nothing until answered', async () => {
    useApiStudioStore.getState().renameCollection(collectionId, 'Orders (local rename)')
    const collectionFile = join(folder, 'shurikly.collection.yaml')
    writeFileSync(collectionFile, readFileSync(collectionFile, 'utf8').replace('name: Orders API', 'name: Orders (remote)'))
    await pushDiskChange(folder)
    expect(sync.useCollectionFolderStatus.getState().byId[collectionId].conflict).toBe(true)
    expect(useApiStudioStore.getState().collections[0].name).toBe('Orders (local rename)')
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(readFileSync(collectionFile, 'utf8')).toContain('Orders (remote)')

    sync.resolveConflict(collectionId, 'disk')
    expect(useApiStudioStore.getState().collections[0].name).toBe('Orders (remote)')
    expect(sync.useCollectionFolderStatus.getState().byId[collectionId].conflict).toBeUndefined()
  })

  it('keeps a broken file untouched and loads everything else', async () => {
    const broken = join(folder, 'broken.request.yaml')
    writeFileSync(broken, 'name: [oops\n')
    await pushDiskChange(folder)
    const status = sync.useCollectionFolderStatus.getState().byId[collectionId]
    expect(status.conflict).toBeUndefined()
    expect(status.errors.map((e) => e.path)).toEqual(['broken.request.yaml'])
    expect(useApiStudioStore.getState().collections[0].requests).toHaveLength(1)

    useApiStudioStore.getState().createRequest(collectionId)
    await vi.waitFor(async () => {
      const { files } = await readCollectionDirectory(folder)
      expect(files['new-request.request.yaml']).toBeDefined()
    }, { timeout: 3000 })
    expect(readFileSync(broken, 'utf8')).toBe('name: [oops\n')
  })

  it('opens a collection folder into a workspace that has never seen it', async () => {
    const other = join(root, 'billing')
    await writeCollectionDirectory(other, {
      'shurikly.collection.yaml': 'formatVersion: 1\nid: billing\nname: Billing\n',
      'invoices/get-invoice.request.yaml': "id: inv\nname: Get invoice\nmethod: GET\nurl: '{{baseUrl}}/invoices/:id'\n"
    })
    nextPick = other
    const id = await sync.openFolderAsCollection()
    expect(id).toBe('billing')
    const billing = useApiStudioStore.getState().collections.find((c) => c.id === 'billing')!
    expect(billing.folder).toEqual({ path: other })
    expect(billing.folders.map((f) => f.name)).toEqual(['invoices'])
    expect(billing.requests[0].folderId).toBe('dir:invoices')
  })

  describe('without losing work', () => {
    const work = join(root, 'work')
    const collectionFile = join(work, 'shurikly.collection.yaml')
    const id = 'work'
    const local = () => useApiStudioStore.getState().collections.find((c) => c.id === id)!
    const status = () => sync.useCollectionFolderStatus.getState().byId[id]
    const onDisk = () => readFileSync(collectionFile, 'utf8')
    const editDisk = (from: string, to: string) => writeFileSync(collectionFile, onDisk().replace(from, to))
    const restart = (whileClosed: () => void) => {
      stop()
      whileClosed()
      stop = sync.startCollectionFolderSync()
    }

    beforeEach(async () => {
      if (local()) {
        sync.forgetCollectionFolder(id)
        useApiStudioStore.setState((s) => ({ collections: s.collections.filter((c) => c.id !== id) }))
      }
      rmSync(work, { recursive: true, force: true })
      await writeCollectionDirectory(work, {
        'shurikly.collection.yaml': 'formatVersion: 1\nid: work\nname: Original\nrequests:\n  - ping\n',
        'ping.request.yaml': 'id: ping\nname: Ping\nmethod: GET\nurl: /ping\n'
      })
      nextPick = work
      expect(await sync.openFolderAsCollection()).toBe(id)
    })

    it('writes edits that never reached the folder before the restart', async () => {
      restart(() => useApiStudioStore.getState().renameCollection(id, 'Edited here'))
      await vi.waitFor(() => expect(onDisk()).toContain('name: Edited here'), { timeout: 3000 })
      expect(local().name).toBe('Edited here')
      expect(status().conflict).toBeUndefined()
    })

    it('loads folder changes made while the app was closed', async () => {
      restart(() => editDisk('Original', 'Pulled'))
      await vi.waitFor(() => expect(local().name).toBe('Pulled'))
      expect(status().conflict).toBeUndefined()
    })

    it('asks after a restart when both sides changed', async () => {
      restart(() => {
        useApiStudioStore.getState().renameCollection(id, 'Edited here')
        editDisk('Original', 'Pulled')
      })
      await vi.waitFor(() => expect(status().conflict).toBe(true))
      expect(local().name).toBe('Edited here')
      expect(onDisk()).toContain('Pulled')
      sync.resolveConflict(id, 'local')
      await vi.waitFor(() => expect(onDisk()).toContain('Edited here'))
    })

    it('takes the folder when the workspace itself is older than the last sync', async () => {
      const { collections, folderSync } = useApiStudioStore.getState()
      useApiStudioStore.getState().renameCollection(id, 'Newer')
      await vi.waitFor(() => expect(onDisk()).toContain('Newer'), { timeout: 3000 })
      restart(() => useApiStudioStore.setState({ collections, folderSync }))
      await vi.waitFor(() => expect(local().name).toBe('Newer'))
      expect(onDisk()).toContain('Newer')
    })

    it('does not delete files that arrived before the watcher noticed them', async () => {
      const pulled = join(work, 'pulled.request.yaml')
      writeFileSync(pulled, 'id: pulled\nname: Pulled\nmethod: GET\nurl: /pulled\n')
      useApiStudioStore.getState().renameCollection(id, 'Edited here')
      await vi.waitFor(() => expect(status().conflict).toBe(true), { timeout: 3000 })
      expect(existsSync(pulled)).toBe(true)
      expect(local().name).toBe('Edited here')
    })

    it('saves without asking when only the formatting changed on disk', async () => {
      writeFileSync(collectionFile, `# a comment\n${onDisk()}`)
      useApiStudioStore.getState().renameCollection(id, 'Edited here')
      await vi.waitFor(() => expect(onDisk()).toContain('Edited here'), { timeout: 3000 })
      expect(status().conflict).toBeUndefined()
    })

    it('saves again once a missing collection file is back', async () => {
      const text = onDisk()
      rmSync(collectionFile)
      await pushDiskChange(work)
      expect(status().fatal).toBeTruthy()
      useApiStudioStore.getState().renameCollection(id, 'Edited meanwhile')
      writeFileSync(collectionFile, text)
      await pushDiskChange(work)
      expect(status().fatal).toBeUndefined()
      await vi.waitFor(() => expect(onDisk()).toContain('Edited meanwhile'), { timeout: 3000 })
      expect(local().name).toBe('Edited meanwhile')
    })

    it('asks before opening a folder over a changed copy', async () => {
      sync.unlinkCollectionFolder(id)
      useApiStudioStore.getState().renameCollection(id, 'Edited here')
      expect(await sync.openFolderAsCollection()).toBe(id)
      expect(status().conflict).toBe(true)
      expect(local()).toMatchObject({ name: 'Edited here', folder: { path: work } })
      expect(onDisk()).toContain('Original')
      sync.resolveConflict(id, 'disk')
      expect(local().name).toBe('Original')
    })

    it('keeps per-request network settings and switched-off form rows through folder edits', async () => {
      const network = { verifySsl: false }
      const urlEncodedRows = [{ id: 'x', key: 'off', value: '1', enabled: false }]
      useApiStudioStore.setState((s) => ({
        collections: s.collections.map((c) =>
          c.id === id ? { ...c, requests: c.requests.map((r) => ({ ...r, network, body: { ...r.body, urlEncodedRows } })) } : c
        )
      }))
      const file = join(work, 'ping.request.yaml')
      writeFileSync(file, readFileSync(file, 'utf8').replace('/ping', '/pong'))
      await pushDiskChange(work)
      expect(local().requests[0]).toMatchObject({ url: '/pong', network, body: { urlEncodedRows } })
    })

    it('keeps saving while a broken file sits in the folder', async () => {
      writeFileSync(join(work, 'broken.request.yaml'), 'name: [oops\n')
      await pushDiskChange(work)
      for (const name of ['First', 'Second']) {
        useApiStudioStore.getState().renameCollection(id, name)
        await vi.waitFor(() => expect(onDisk()).toContain(name), { timeout: 3000 })
      }
      expect(status().conflict).toBeUndefined()
      expect(readFileSync(join(work, 'broken.request.yaml'), 'utf8')).toBe('name: [oops\n')
    })
  })
})
