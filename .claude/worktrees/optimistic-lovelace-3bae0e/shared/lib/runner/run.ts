/**
 * The collection runner loop, shared by the app (requests go over IPC to the main process) and
 * the `shurikly run` command line (requests go straight to the Node engine). Everything that
 * touches the network or the script sandbox comes in through `RunnerEngine`.
 */
import type {
  ApiCollection,
  ApiExecutionResult,
  ApiRequest,
  ApiTestRun,
  CollectionRunnerItemResult,
  CollectionRunnerOptions,
  CollectionRunnerReport,
  PreRequestScriptResult,
  ResolvedHttpRequest,
  RunApiTestsInput,
  RunPreRequestScriptInput,
  ScriptLogEntry
} from '../../types/api-studio'
import { finishExecution, prepareRequest } from './prepare'
import { collectFolderTreeRequests } from './folder-tree'
import { applyParentInheritance } from './inheritance'

export interface RunnerEngine {
  execute(resolved: ResolvedHttpRequest): Promise<ApiExecutionResult>
  runPreRequest(input: RunPreRequestScriptInput): Promise<PreRequestScriptResult>
  runTests(input: RunApiTestsInput): Promise<ApiTestRun>
}

export interface RunnerProgress {
  current: number
  total: number
  currentName: string
}

/** Everything known about one finished request, for reporters that want more than the summary row. */
export interface RunnerItemEvent {
  index: number
  /** The request after folder/collection inheritance. */
  request: ApiRequest
  result: CollectionRunnerItemResult
  resolved?: ResolvedHttpRequest
  response?: ApiExecutionResult
  logs: ScriptLogEntry[]
}

export interface RunRequestsOptions extends CollectionRunnerOptions {
  engine: RunnerEngine
  collectionName: string
  scopeLabel: string
  variables?: Record<string, string>
  collection?: ApiCollection
  /** Overrides every request's own timeout. */
  timeoutMs?: number
  onProgress?: (progress: RunnerProgress) => void
  onItem?: (event: RunnerItemEvent) => void
  shouldAbort?: () => boolean
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRequestFailed(
  response: ApiExecutionResult,
  testResults: CollectionRunnerItemResult['testResults']
): boolean {
  if (response.error && !response.aborted) return true
  if (response.status >= 400) return true
  return testResults.some((t) => !t.passed)
}

/** Runs the requests in order and also returns the variables as scripts left them. */
export async function runRequests(
  requests: ApiRequest[],
  options: RunRequestsOptions
): Promise<{ report: CollectionRunnerReport; variables: Record<string, string> }> {
  const { engine } = options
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
    const logs: ScriptLogEntry[] = []

    const failItem = (error: string): boolean => {
      failed++
      const result: CollectionRunnerItemResult = {
        requestId: request.id,
        requestName: request.name,
        method: request.method,
        url: request.url,
        ok: false,
        status: 0,
        timeMs: 0,
        error,
        testResults: []
      }
      results.push(result)
      options.onItem?.({ index: i, request, result, logs })
      return Boolean(options.stopOnFail)
    }

    let preError: string | undefined
    if (request.preRequestScript?.trim()) {
      const pre = await engine.runPreRequest({
        script: request.preRequestScript,
        variables: runtimeVariables
      })
      runtimeVariables = pre.variables
      logs.push(...(pre.logs ?? []))
      preError = pre.error
    }

    let resolved: ResolvedHttpRequest | undefined
    let stop = false
    if (preError) {
      stop = failItem(preError)
    } else if (!request.url.trim()) {
      stop = failItem('Missing URL')
    } else {
      try {
        resolved = prepareRequest(request, {
          variables: runtimeVariables,
          timeoutMs: options.timeoutMs ?? request.timeoutMs
        })
      } catch (error) {
        stop = failItem(error instanceof Error ? error.message : 'Could not prepare the request')
      }
    }
    if (stop) {
      stoppedEarly = true
      break
    }
    if (!resolved) {
      if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
      continue
    }

    const reqStarted = performance.now()
    const response = finishExecution(request, await engine.execute(resolved))
    const timeMs = Math.round(performance.now() - reqStarted)
    // Later requests see what the tests saved (a login's token, a created id).
    let testResults: CollectionRunnerItemResult['testResults'] = []
    if (request.tests?.trim()) {
      const tests = await engine.runTests({
        script: request.tests,
        request,
        response,
        variables: runtimeVariables
      })
      testResults = tests.results
      runtimeVariables = tests.variables ?? runtimeVariables
      logs.push(...(tests.logs ?? []))
    }
    const requestFailed = isRequestFailed(response, testResults)

    if (requestFailed) failed++
    else passed++

    const result: CollectionRunnerItemResult = {
      requestId: request.id,
      requestName: request.name,
      method: request.method,
      url: request.url,
      ok: !requestFailed,
      status: response.status,
      timeMs,
      error: response.error,
      testResults
    }
    results.push(result)
    options.onItem?.({ index: i, request, result, resolved, response, logs })

    if (requestFailed && options.stopOnFail) {
      stoppedEarly = true
      break
    }

    if (options.delayMs > 0 && i < requests.length - 1) await sleep(options.delayMs)
  }

  return {
    report: {
      collectionName: options.collectionName,
      scopeLabel: options.scopeLabel,
      total: requests.length,
      passed,
      failed,
      durationMs: Math.round(performance.now() - started),
      results,
      stoppedEarly
    },
    variables: runtimeVariables
  }
}

export async function runRequestList(
  requests: ApiRequest[],
  options: RunRequestsOptions
): Promise<CollectionRunnerReport> {
  return (await runRequests(requests, options)).report
}

export function collectCollectionRequests(
  collection: ApiCollection,
  folderId?: string | null
): ApiRequest[] {
  if (folderId) {
    return collection.requests.filter((r) => r.folderId === folderId)
  }
  return [...collection.requests]
}

export function collectFolderRequests(collection: ApiCollection, folderId: string): ApiRequest[] {
  return collectFolderTreeRequests(collection.folders, collection.requests, folderId)
}
