/** @vitest-environment happy-dom */
import { expect, it, vi } from 'vitest'

;(window as unknown as { electronAPI: unknown }).electronAPI = {
  workspace: { load: vi.fn(async () => ({ success: true, data: { payload: null, source: 'none' } })), save: vi.fn(), saveSync: vi.fn() }
}
const { splitCookies } = await import('@/modules/api-studio/components/ResponseViewer')

it('does not read a cookie out of an expiry date', () => {
  const header = 'a=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Path=/, b=2; HttpOnly,c=x=y'
  expect(splitCookies(header).map((c) => [c.name, c.value])).toEqual([['a', '1'], ['b', '2'], ['c', 'x=y']])
})
