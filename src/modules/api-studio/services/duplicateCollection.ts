import { v4 as uuidv4 } from 'uuid'
import type { ApiCollection, KeyValuePair } from '../types/api.types'

const copyRows = (rows: KeyValuePair[] | undefined) => rows?.map((row) => ({ ...row, id: uuidv4() }))

/**
 * The same collection with fresh ids. The result is workspace-only: it does not inherit the
 * original's folder link or Code Scanner origin, so neither can overwrite it.
 */
export function withFreshIds(source: ApiCollection): ApiCollection {
  const rest = structuredClone(source)
  delete rest.folder
  delete rest.source

  const folderIds = new Map(rest.folders.map((f) => [f.id, uuidv4()]))
  const folderId = (id: string | null | undefined) => (id ? (folderIds.get(id) ?? null) : null)

  return {
    ...rest,
    id: uuidv4(),
    headers: copyRows(rest.headers),
    folders: rest.folders.map((f) => ({
      ...f,
      id: folderIds.get(f.id)!,
      parentId: folderId(f.parentId),
      headers: copyRows(f.headers)
    })),
    requests: rest.requests.map((r) => ({ ...r, id: uuidv4(), folderId: folderId(r.folderId) })),
    documents: rest.documents?.map((d) => ({ ...d, id: uuidv4() }))
  }
}

/** A detached copy of a collection, named so it can sit next to the original. */
export function cloneCollection(source: ApiCollection, existingNames: string[]): ApiCollection {
  const taken = new Set(existingNames)
  let name = `${source.name} (copy)`
  for (let n = 2; taken.has(name); n++) name = `${source.name} (copy ${n})`
  const now = new Date().toISOString()
  return { ...withFreshIds(source), name, createdAt: now, updatedAt: now }
}
