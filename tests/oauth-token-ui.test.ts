/** @vitest-environment happy-dom */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OAuth2TokenInput, RequestAuth } from '@shared/types/api-studio'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: toastError, message: vi.fn() } }))

describe('Get token button', () => {
  let root: Root
  const exchangeToken = vi.fn(async (_input: OAuth2TokenInput) => ({ success: true, data: { accessToken: 'abc' } }))
  const onChange = vi.fn()
  const auth: RequestAuth = {
    type: 'oauth2',
    oauth2GrantType: 'client_credentials',
    oauth2TokenUrl: '{{authUrl}}/token',
    oauth2ClientId: 'me',
    oauth2ClientSecret: '{{secret}}'
  }

  async function clickGetToken(variables: { key: string; value: string }[]) {
    const ok = <T,>(data?: T) => ({ success: true as const, data })
    ;(window as unknown as { electronAPI: unknown }).electronAPI = {
      workspace: { load: async () => ok({ payload: null, source: 'none', restored: false, encrypted: true }), save: async () => ok({}), saveSync: () => ok({}) },
      apiStudio: { oauth2: { exchangeToken } }
    }
    const { useApiStudioStore } = await import('@/modules/api-studio/stores/apiStudioStore')
    const { AuthTab } = await import('@/modules/api-studio/components/request/AuthTab')
    await vi.waitFor(() => expect(useApiStudioStore.persist.hasHydrated()).toBe(true))
    const env = useApiStudioStore.getState().createEnvironment('Local')
    useApiStudioStore.getState().updateEnvironmentVariables(env.id, variables.map((v) => ({ id: v.key, enabled: true, ...v })))
    useApiStudioStore.getState().setActiveEnvironment(env.id)
    const container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(async () => root.render(createElement(AuthTab, { auth, onChange })))
    const button = [...container.querySelectorAll('button')].find((b) => /token/i.test(b.textContent ?? ''))!
    await act(async () => button.click())
  }

  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    act(() => root.unmount())
    document.body.innerHTML = ''
  })

  it('fills in variables but keeps them in the saved settings', async () => {
    await clickGetToken([{ key: 'authUrl', value: 'https://auth.test' }, { key: 'secret', value: 's3' }])
    expect(exchangeToken.mock.calls[0][0]).toMatchObject({ tokenUrl: 'https://auth.test/token', clientSecret: 's3' })
    expect(onChange).toHaveBeenCalledWith({ ...auth, oauth2AccessToken: 'abc', oauth2RefreshToken: undefined })
  })

  it('names a variable that is not defined and sends nothing', async () => {
    await clickGetToken([{ key: 'authUrl', value: 'https://auth.test' }])
    expect(exchangeToken).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('{{secret}} is not defined in the active environment')
  })
})
