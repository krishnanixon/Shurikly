import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface DocDrawerState {
  open: boolean
  width: number
  collectionId: string | null
  docId: string | null
  /** Expands the drawer on one collection document. */
  show: (collectionId: string, docId: string) => void
  /** Points the drawer at a collection without expanding or collapsing it. */
  follow: (collectionId: string) => void
  selectDoc: (docId: string) => void
  setOpen: (open: boolean) => void
  setWidth: (width: number) => void
}

export const useDocDrawerStore = create<DocDrawerState>()(
  persist(
    (set) => ({
      open: false,
      width: 380,
      collectionId: null,
      docId: null,
      show: (collectionId, docId) => set({ open: true, collectionId, docId }),
      follow: (collectionId) => set((s) => (s.collectionId === collectionId ? s : { collectionId, docId: null })),
      selectDoc: (docId) => set({ docId }),
      setOpen: (open) => set({ open }),
      setWidth: (width) => set({ width })
    }),
    { name: 'api-studio-doc-drawer' }
  )
)
