import type {
  ApiCollection,
  ApiRequest,
  ApiTestResult,
  CollectionRunnerItemResult,
  CollectionRunnerOptions,
  CollectionRunnerReport
} from '../types/api.types'
import type { ApiTestRun, RunApiTestsInput } from '@shared/types/api-studio'
import { prepareRequest, executeResolved, finishExecution } from './apiClient'
import { collectFolderTreeRequests } from './folderTree'
import { applyParentInheritance } from './inheritance'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runPreRequestScript(
  request: ApiRequest,
  variables: Record<string, string>
): Promise<{ variables: Record<string, string>; error?: string }> {
  if (!request.preRequestScript?.trim()) return { variables }
  const res = await window.electronAPI.apiStudio.runPreRequest({
    script: request.preRequestScript,
    variables
  })
  if (!res.success || !res.data) {
    return { variables, error: res.error ?? 'Pre-request script failed' }
  }
  return res.data
}

/** Runs a test script. A script that could not run at all comes back as one failed test. */
export async function runTestScript(input: RunApiTestsInput): Promise<ApiTestRun> {
  let error: string | undefined
  try {
    const res = await window.electronAPI.apiStudio.runTests(input)
    if (res.success && res.data) return res.data
    error = res.error
  } catch (e) {
    error = e instanceof Error ? e.message : undefined
  }
  return { results: [{ name: 'Script execution', passed: false, error: error ?? 'Test script failed to run' }] }
}

function isRequestFailed(
  response: Awaited<ReturnType<typeof executeResolved>>,
  testResults: ApiTestResult[]
): boolean {
  // No response at all: nothing the tests say can make this a pass.
  if (response.status === 0) return true
  // With tests, they decide: a request may be meant to return a 404.
  if (testResults.length > 0) return testResults.some((t) => !t.passed)
  return Boolean(response.error) || response.status >= 400
}

export interface RunnerProgress {
  current: number
  total: number
  currentName: string
}

export async function runRequestList(
  requests: ApiRequest[],
  options: CollectionRunnerOptions & {
    collectionName: string
    scopeLabel: string
    variables?: Record<string, string>
    collection?: ApiCollection
    onProgress?: (progress: RunnerProgress) => void
    shouldAbort?: () => boolean
  }
): Promise<CollectionRunnerReport> {
  const started = performance.now()
  const results: CollectionRunnerItemResult[] = []
  let passed = 0
  let failed = 0
  let stoppedEarly = false
  let runtimeVariables = { ...(options.variables ?? {}) }

  for (let i = 0; i < requests.length; i++) {
    if (options.shouldAbort?.()) {
      stoppedEarly = true
      break
    }

    const request = options.collection
      ? applyParentInheritance(requests[i], options.collection)
      : requests[i]
    options.onProgress?.({ current: i + 1, total: requests.length, currentName: request.name })

    const pre = await runPreRequestScript(request, runtimeVariables)
    runtimeVariables = pre.variables

    if (pre.error) {
      failed++
      results.push({
        requestId: request.id,
        requestName: request.name,
        method: request.method,
        url: request.url,
        ok: false,
        status: 0,
        timeMs: 0,
        error: pre.error,
        testResults: []
      })
      if (options.stopOnFail) {
        stoppedEarly = true
        break
      }
      if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
      continue
    }

    if (!request.url.trim()) {
      failed++
      results.push({
        requestId: request.id,
        requestName: request.name,
        method: request.method,
        url: request.url,
        ok: false,
        status: 0,
        timeMs: 0,
        error: 'Missing URL',
        testResults: []
      })
      if (options.stopOnFail) {
        stoppedEarly = true
        break
      }
      if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
      continue
    }

    let resolved
    try {
      resolved = prepareRequest(request, {
        variables: runtimeVariables,
        timeoutMs: request.timeoutMs
      })
    } catch (error) {
      failed++
      results.push({
        requestId: request.id,
        requestName: request.name,
        method: request.method,
        url: request.url,
        ok: false,
        status: 0,
        timeMs: 0,
        error: error instanceof Error ? error.message : 'Could not prepare the request',
        testResults: []
      })
      if (options.stopOnFail) {
        stoppedEarly = true
        break
      }
      if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
      continue
    }
    const reqStarted = performance.now()
    const response = finishExecution(request, await executeResolved(resolved))
    const timeMs = Math.round(performance.now() - reqStarted)
    // Later requests see what the tests saved (a login's token, a created id).
    const tests = request.tests?.trim()
      ? await runTestScript({ script: request.tests, request, response, variables: runtimeVariables })
      : { results: [] }
    runtimeVariables = tests.variables ?? runtimeVariables
    const testResults = tests.results
    const requestFailed = isRequestFailed(response, testResults)

    if (requestFailed) failed++
    else passed++

    results.push({
      requestId: request.id,
      requestName: request.name,
      method: request.method,
      url: request.url,
      ok: !requestFailed,
      status: response.status,
      timeMs,
      error: response.error,
      testResults
    })

    if (requestFailed && options.stopOnFail) {
      stoppedEarly = true
      break
    }

    if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
  }

  return {
    collectionName: options.collectionName,
    scopeLabel: options.scopeLabel,
    total: requests.length,
    passed,
    failed,
    durationMs: Math.round(performance.now() - started),
    results,
    stoppedEarly
  }
}

export function collectCollectionRequests(collection: ApiCollection, folderId?: string | null): ApiRequest[] {
  if (folderId) {
    return collection.requests.filter((r) => r.folderId === folderId)
  }
  return [...collection.requests]
}

export function collectFolderRequests(collection: ApiCollection, folderId: string): ApiRequest[] {
  return collectFolderTreeRequests(collection.folders, collection.requests, folderId)
}
