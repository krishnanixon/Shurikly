/** @vitest-environment happy-dom */
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiExecutionResult } from '@shared/types/api-studio'
import type { MockRoute, MockServer } from '@shared/types/mock-server'
import { createDefaultMockRoute, createDefaultMockServer } from '@shared/lib/mock-server/defaults'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ok = <T>(data?: T) => ({ success: true as const, data })
let saved: MockServer

;(window as unknown as { electronAPI: unknown }).electronAPI = {
  workspace: {
    load: async () => ok({ payload: null, source: 'none', restored: false, encrypted: true }),
    save: async () => ok({ encrypted: true }),
    saveSync: () => ok({ encrypted: true })
  },
  mockServer: {
    // Copies, like real IPC: every reply is a new object.
    list: async () => ok([structuredClone(saved)]),
    statuses: async () => ok([]),
    logs: async () => ok([]),
    save: async (server: MockServer) => ok(structuredClone((saved = server))),
    upsertRoute: async ({ route }: { route: MockRoute }) => {
      const exists = saved.routes.some((r) => r.id === route.id)
      saved = { ...saved, routes: exists ? saved.routes.map((r) => (r.id === route.id ? route : r)) : [...saved.routes, route] }
      return ok(structuredClone(saved))
    }
  }
}

const { useMockServerStore } = await import('@/modules/mock-server/stores/mockServerStore')
const { MockServersPage } = await import('@/modules/mock-server/pages/MockServersPage')
const { useApiStudioStore } = await import('@/modules/api-studio/stores/apiStudioStore')
const { RequestTabBar } = await import('@/modules/api-studio/components/RequestTabBar')

// happy-dom loops forever when the closing menu and the opening dialog both move focus.
vi.mock('@/modules/api-studio/components/ConfirmDialog', () => ({
  ConfirmDialog: (props: { open: boolean; confirmLabel: string; description: string; onConfirm: () => void }) =>
    props.open ? createElement('button', { onClick: props.onConfirm, title: props.description }, props.confirmLabel) : null
}))

let root: Root | null = null

async function render(node: ReactNode) {
  const container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () => root!.render(node))
}

function unmount() {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
}

const click = (el: Element | undefined | null) => act(async () => (el as HTMLElement).click())
const byText = (selector: string, text: string) =>
  [...document.querySelectorAll(selector)].find((el) => el.textContent?.trim() === text)

afterEach(unmount)

describe('unsaved mock routes', () => {
  const path = () => document.querySelector<HTMLInputElement>('input[aria-label="Route path"]')!
  const page = () => createElement(MemoryRouter, null, createElement(MockServersPage))

  async function typePath(value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(path(), value)
      path().dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  beforeEach(async () => {
    saved = { ...createDefaultMockServer('Mock', 4010), routes: [createDefaultMockRoute('GET', '/users'), createDefaultMockRoute('GET', '/orders')] }
    useMockServerStore.setState({ servers: [saved], selectedServerId: saved.id, selectedRouteId: saved.routes[0].id, routeDrafts: {} })
    await render(page())
    await typePath('/users/:id')
  })

  it('survive a refresh and a server save', async () => {
    await act(() => useMockServerStore.getState().refresh())
    expect(path().value).toBe('/users/:id')
    await act(() => useMockServerStore.getState().saveServer({ ...saved, name: 'Renamed' }))
    expect(path().value).toBe('/users/:id')
  })

  it('survive opening another route and leaving the page', async () => {
    act(() => useMockServerStore.getState().selectRoute(saved.routes[1].id))
    expect(path().value).toBe('/orders')
    unmount()
    await render(page())
    act(() => useMockServerStore.getState().selectRoute(saved.routes[0].id))
    expect(path().value).toBe('/users/:id')
  })

  it('can be discarded', async () => {
    await click(byText('button', 'Discard changes'))
    expect(path().value).toBe('/users')
    expect(byText('button', 'Discard changes')).toBeUndefined()
  })

  it('are cleared by saving the route', async () => {
    await click(byText('button', 'Save route'))
    expect(saved.routes[0].path).toBe('/users/:id')
    expect(useMockServerStore.getState().routeDrafts).toEqual({})
  })

  it('keep an example added from API Studio', async () => {
    const response = { status: 201, statusText: 'Created', headers: {}, data: '{}', contentType: 'application/json' } as ApiExecutionResult
    const request = { method: 'GET', url: 'http://localhost/users', name: 'Users' } as never
    await act(() => useMockServerStore.getState().addExampleFromResponse(request, response, saved.id))
    await click(byText('button', 'Save route'))
    expect(saved.routes[0].path).toBe('/users/:id')
    expect(saved.routes[0].responses.map((r) => r.status)).toEqual([200, 201])
  })
})

describe('closing tabs with unsaved edits', () => {
  const store = () => useApiStudioStore.getState()

  beforeAll(async () => {
    await vi.waitFor(() => expect(useApiStudioStore.persist.hasHydrated()).toBe(true))
  })

  beforeEach(async () => {
    useApiStudioStore.setState({ tabs: [], activeTabId: null })
    for (let i = 0; i < 3; i++) store().openScratchTab()
    useApiStudioStore.setState((s) => ({ tabs: s.tabs.map((t, i) => ({ ...t, dirty: i === 2 })) }))
    await render(createElement(RequestTabBar))
  })

  async function choose(tabIndex: number, item: string) {
    const tab = document.querySelector(`[data-tab-id="${store().tabs[tabIndex].id}"]`)!
    await act(async () => {
      tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    await click(byText('[role="menuitem"]', item))
  }

  for (const item of ['Close others', 'Close to the right']) {
    it(`"${item}" asks first`, async () => {
      await choose(0, item)
      expect(store().tabs).toHaveLength(3)
      await click(byText('button', 'Discard'))
      expect(store().tabs).toHaveLength(1)
    })
  }

  it('does not ask when no closed tab has edits', async () => {
    await choose(2, 'Close others')
    expect(store().tabs.map((t) => t.dirty)).toEqual([true])
  })
})
