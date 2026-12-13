import type { RunResult } from '../types'
import { VERSION } from '../version'

/** The whole run as JSON, for scripts and dashboards. Bodies and header values are not included. */
export function renderJsonReport(result: RunResult): string {
  return `${JSON.stringify({ tool: { name: 'shurikly', version: VERSION }, ...result }, null, 2)}\n`
}
