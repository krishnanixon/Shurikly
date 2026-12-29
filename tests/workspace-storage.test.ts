import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const save = vi.fn()
const saveSync = vi.fn()
const listeners: Record<string, () => void> = {}

async function openStorage() {
  vi.resetModules()
  const { workspaceStateStorage } = await import('../src/modules/api-studio/services/workspaceStorage')
  await workspaceStateStorage.getItem('api-studio')
  return workspaceStateStorage
}

describe('workspace save failures', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() })
    vi.stubGlobal('window', {
      addEventListener: (name: string, fn: () => void) => (listeners[name] = fn),
      electronAPI: {
        workspace: {
          load: async () => ({ success: true, data: { payload: '{}', source: 'primary', restored: false, encrypted: true } }),
          save,
          saveSync
        }
      }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the error, and Retry saves the same work', async () => {
    save.mockResolvedValueOnce({ success: false, error: 'Disk full' }).mockResolvedValueOnce({ success: true })
    const storage = await openStorage()
    storage.setItem('api-studio', 'edit')
    await vi.runAllTimersAsync()

    expect(toast.error).toHaveBeenCalledTimes(1)
    const options = toast.error.mock.calls[0]![1] as { description: string; duration: number; action: { onClick: () => void } }
    expect(options).toMatchObject({ description: 'Disk full', duration: Infinity })
    expect(toast.dismiss).not.toHaveBeenCalled()

    options.action.onClick()
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenLastCalledWith('edit')
    expect(toast.dismiss).toHaveBeenCalledTimes(1)
  })

  it('tries the unsaved work again on quit', async () => {
    save.mockRejectedValueOnce(new Error('IPC failed'))
    const storage = await openStorage()
    storage.setItem('api-studio', 'edit')
    await vi.runAllTimersAsync()

    listeners.beforeunload!()
    expect(saveSync).toHaveBeenCalledWith('edit')
  })

  it('never replaces a newer edit with the one that failed', async () => {
    let fail!: (value: unknown) => void
    save.mockReturnValueOnce(new Promise((resolve) => (fail = resolve))).mockResolvedValue({ success: true })
    const storage = await openStorage()
    storage.setItem('api-studio', 'old')
    await vi.runAllTimersAsync()
    storage.setItem('api-studio', 'new')
    fail({ success: false, error: 'Disk full' })
    await vi.runAllTimersAsync()

    expect(save.mock.calls.map(([value]) => value as string)).toEqual(['old', 'new'])
  })
})
