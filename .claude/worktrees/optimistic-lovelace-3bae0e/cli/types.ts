import type { ApiTestResult, ScriptLogEntry } from '@shared/types/api-studio'

/** One request as the reporters see it. Header values and bodies are left out on purpose (secrets). */
export interface RunItem {
  iteration: number
  requestId: string
  name: string
  /** Folder names from the collection root, e.g. `["users", "admin"]`. */
  folderPath: string[]
  method: string
  /** URL after variables, path and query parameters, as sent. Falls back to the raw URL. */
  url: string
  ok: boolean
  status: number
  statusText: string
  timeMs: number
  sizeBytes: number
  error?: string
  tests: ApiTestResult[]
  logs: ScriptLogEntry[]
}

export interface RunIteration {
  index: number
  /** The data row used for this iteration, if any. */
  data?: Record<string, string>
  items: RunItem[]
}

export interface RunStats {
  iterations: { total: number; failed: number }
  requests: { total: number; failed: number }
  tests: { total: number; failed: number }
}

export interface RunResult {
  collection: { name: string; path: string }
  environment?: string
  startedAt: string
  durationMs: number
  iterations: RunIteration[]
  stats: RunStats
  /** True when --bail stopped the run before everything ran. */
  bailed: boolean
  warnings: string[]
}

export function computeStats(iterations: RunIteration[]): RunStats {
  const stats: RunStats = {
    iterations: { total: iterations.length, failed: 0 },
    requests: { total: 0, failed: 0 },
    tests: { total: 0, failed: 0 }
  }
  for (const iteration of iterations) {
    let iterationFailed = false
    for (const item of iteration.items) {
      stats.requests.total++
      if (!item.ok) {
        stats.requests.failed++
        iterationFailed = true
      }
      stats.tests.total += item.tests.length
      stats.tests.failed += item.tests.filter((t) => !t.passed).length
    }
    if (iterationFailed) stats.iterations.failed++
  }
  return stats
}

export function itemLabel(item: Pick<RunItem, 'folderPath' | 'name'>): string {
  return [...item.folderPath, item.name].join(' / ')
}
