import { create } from 'zustand'

/** The document or note global search wants the collection overview to open. */
export const useSearchTargetStore = create<{ docId: string | null; setDocId: (docId: string | null) => void }>((set) => ({
  docId: null,
  setDocId: (docId) => set({ docId })
}))
