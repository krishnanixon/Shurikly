import type { ApiRequest, CollectionRunnerReport } from '../types/api.types'
import {
  runRequestList as runShared,
  type RunRequestsOptions,
  type RunnerEngine
} from '@shared/lib/runner/run'
import { executeResolved } from './apiClient'

export {
  collectCollectionRequests,
  collectFolderRequests,
  type RunnerProgress
} from '@shared/lib/runner/run'

/** The app's engine: requests and scripts run in the main process over IPC. */
export const ipcRunnerEngine: RunnerEngine = {
  execute: executeResolved,
  async runPreRequest(input) {
    const res = await window.electronAPI.apiStudio.runPreRequest(input)
    if (!res.success || !res.data) {
      return { variables: input.variables, error: res.error ?? 'Pre-request script failed' }
    }
    return res.data
  },
  async runTests(input) {
    const res = await window.electronAPI.apiStudio.runTests(input)
    return res.success && res.data
      ? { ...res.data, variables: res.data.variables ?? input.variables }
      : { results: [], variables: input.variables }
  }
}

export function runRequestList(
  requests: ApiRequest[],
  options: Omit<RunRequestsOptions, 'engine'>
): Promise<CollectionRunnerReport> {
  return runShared(requests, { ...options, engine: ipcRunnerEngine })
}
