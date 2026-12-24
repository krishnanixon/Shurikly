import { toast } from 'sonner'
import { useApiStudioStore } from '@/modules/api-studio/stores/apiStudioStore'
import { useAssistantStore } from './assistant.store'
import { responseContext } from './response-context'
import type { CheckTarget } from './suggested-request'

/** The collection the user is looking at: its overview, or the open request's collection. */
export function currentCollectionId(s: ReturnType<typeof useApiStudioStore.getState>): string {
  const tab = s.tabs.find((t) => t.id === s.activeTabId)
  return (tab ? tab.collectionId : s.overview?.collectionId) ?? ''
}

export function updateOverview(collectionId: string, description: string): void {
  const store = useApiStudioStore.getState()
  const collection = store.collections.find((c) => c.id === collectionId)
  if (!collection) return void toast.error('Choose a collection first')
  if (description.includes('[REDACTED]')) return void toast.error('This text has hidden secrets in it, so it was not saved. Edit the overview by hand.')
  const previous = collection.description
  store.updateCollectionSettings(collectionId, { description })
  store.openOverview(collectionId)
  toast.success(`Overview of ${collection.name} updated`, {
    action: { label: 'Undo', onClick: () => useApiStudioStore.getState().updateCollectionSettings(collectionId, { description: previous }) }
  })
}

/** Sends a request (the named one, or the open one) and asks the assistant about the result. */
export async function checkApi(collectionId: string, target?: CheckTarget): Promise<void> {
  const store = useApiStudioStore.getState()
  let tabId = store.activeTabId
  if (target) {
    const requests = store.collections.find((c) => c.id === collectionId)?.requests ?? []
    const same = (a: string, b?: string) => a.trim().toLowerCase() === (b ?? '').trim().toLowerCase()
    const named = requests.filter((r) => same(r.name, target.name))
    const match = named.find((r) => same(r.method, target.method)) ?? named[0]
    if (!match) return void toast.error(`No request called "${target.name}" in this collection`)
    store.openRequestTab(collectionId, match.id)
    tabId = useApiStudioStore.getState().activeTabId
  }
  if (!tabId) return void toast.error('Open a request to check it')
  await useApiStudioStore.getState().sendTabRequest(tabId)
  const tab = useApiStudioStore.getState().tabs.find((t) => t.id === tabId)
  if (!tab?.response) return
  const failed = tab.testResults.filter((t) => !t.passed).map((t) => `Failed test: ${t.name}${t.error ? ` — ${t.error}` : ''}`)
  useAssistantStore
    .getState()
    .askAbout(
      [responseContext(tab.request, tab.response), ...failed].join('\n'),
      `Check this API (${tab.request.name}): is the response right, are there errors, and what should I fix?`
    )
  await useAssistantStore.getState().send()
}
