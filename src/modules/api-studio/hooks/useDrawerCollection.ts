import { useEffect } from 'react'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { useDocDrawerStore } from '../stores/docDrawerStore'

/** The collection whose documents the drawer shows, or null when it has none. */
export function useDrawerCollection() {
  const activeCollectionId = useApiStudioStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.collectionId)
  const activeHasDocs = useApiStudioStore((s) =>
    Boolean(s.collections.find((c) => c.id === activeCollectionId)?.documents?.length)
  )
  const follow = useDocDrawerStore((s) => s.follow)
  const collectionId = useDocDrawerStore((s) => s.collectionId)

  // Switching to a request from a documented collection brings its documents along.
  useEffect(() => {
    if (activeCollectionId && activeHasDocs) follow(activeCollectionId)
  }, [activeCollectionId, activeHasDocs, follow])

  return useApiStudioStore((s) => {
    const collection = s.collections.find((c) => c.id === collectionId)
    return collection?.documents?.length ? collection : null
  })
}

export type DrawerCollection = NonNullable<ReturnType<typeof useDrawerCollection>>
