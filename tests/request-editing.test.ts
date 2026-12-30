/** @vitest-environment happy-dom */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ApiRequest, RequestBody } from '@shared/types/api-studio'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const ok = <T>(data?: T) => ({ success: true as const, data })
;(window as unknown as { electronAPI: unknown }).electronAPI = {
  workspace: {
    load: async () => ok({ payload: null, source: 'none', restored: false, encrypted: true }),
    save: async () => ok({ encrypted: true }),
    saveSync: () => ok({ encrypted: true })
  },
  apiStudio: {
    sendRequest: async () => ok({ ok: true, status: 200, statusText: '', headers: {}, data: '', isBinary: false, contentType: '', timeMs: 1, sizeBytes: 0 })
  }
}

const { useApiStudioStore } = await import('@/modules/api-studio/stores/apiStudioStore')
const { BodyTab } = await import('@/modules/api-studio/components/request/BodyTab')
const { createEmptyRequest } = await import('@/modules/api-studio/services/requestBuilder')
const { generateSnippet, SNIPPET_LANGUAGES } = await import('@/modules/api-studio/services/codeGenerator')

const store = () => useApiStudioStore.getState()
const request = (patch: Partial<ApiRequest>): ApiRequest => ({ ...createEmptyRequest('r'), url: 'https://a.test/x', ...patch })

describe('URL-encoded form table', () => {
  let root: Root
  let body: RequestBody = { type: 'x-www-form-urlencoded', content: 'a=1\nb=2' }
  const draw = () => act(async () => root.render(createElement(BodyTab, { body, onChange: (next) => { body = next } })))
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]

  afterEach(() => {
    act(() => root.unmount())
    document.body.innerHTML = ''
  })

  it('keeps a row that is switched off, and adds rows', async () => {
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await draw()
    await act(async () => boxes()[0].click())
    expect(body.content).toBe('b=2')
    await draw()
    expect(boxes().map((box) => box.checked).slice(0, 2)).toEqual([false, true])
    await act(async () => boxes()[0].click())
    expect(body.content).toBe('a=1\nb=2')

    await draw()
    const before = boxes().length
    await act(async () => [...document.querySelectorAll('button')].find((b) => /add/i.test(b.textContent ?? ''))!.click())
    await draw()
    expect(boxes()).toHaveLength(before + 1)
  })
})

describe('requests outside their collection', () => {
  beforeAll(async () => {
    await vi.waitFor(() => expect(useApiStudioStore.persist.hasHydrated()).toBe(true))
  })

  it('reopens history with its collection, so inherited auth still applies', async () => {
    const { id } = store().createCollection('API')
    store().createRequest(id)
    const saved = store().collections[0].requests[0]
    const tab = store().openRequestTab(id, saved.id) ?? store().activeTabId!
    store().updateDraft(tab, { url: 'https://a.test' })
    await store().sendTabRequest(tab)
    store().openHistoryEntry(store().history[0])
    expect(store().tabs.at(-1)).toMatchObject({ collectionId: id })

    useApiStudioStore.setState({ collections: [] })
    store().openHistoryEntry(store().history[0])
    expect(store().tabs.at(-1)!.collectionId).toBeUndefined()
  })

  it('moves open tabs out of a deleted folder', () => {
    const { id } = store().createCollection('API')
    useApiStudioStore.setState((s) => ({
      tabs: [],
      collections: s.collections.map((c) => ({
        ...c,
        folders: [{ id: 'f', name: 'F' }, { id: 'g', name: 'G', parentId: 'f' }],
        requests: [request({ id: 'r', folderId: 'g' })]
      }))
    }))
    store().openRequestTab(id, 'r')
    store().deleteFolder(id, 'f')
    expect(store().tabs[0].request.folderId).toBeNull()
    store().saveTab(store().tabs[0].id)
    expect(store().collections[0].requests[0].folderId).toBeNull()
  })
})

describe('snippets', () => {
  it.each(SNIPPET_LANGUAGES)('say what is missing and keep variables readable: $id', ({ id }) => {
    const code = generateSnippet(
      request({
        method: 'POST',
        queryParams: [{ id: 'q', key: 'q', value: '{{term}}', enabled: true }],
        auth: { type: 'digest', digestUsername: 'a' } as ApiRequest['auth'],
        body: { type: 'form-data', content: '', formData: [{ id: 'f', key: 'f', value: 'v', enabled: true, type: 'text' }] }
      }),
      id
    )
    expect(code).toContain('q={{term}}')
    expect(code).toContain('DIGEST auth is signed')
    expect(code.includes('form-data body is not included')).toBe(id !== 'curl')
    if (id === 'php') expect(code.startsWith('<?php\n//')).toBe(true)
  })
})
