/** Readable console output: one block per request as it finishes, then a summary table and the failures. */
import type { RunItem, RunResult } from '../types'
import { itemLabel } from '../types'
import { formatBytes, formatDuration } from './format'

export interface ConsoleReporterOptions {
  write: (text: string) => void
  color: boolean
}

const CODES = { red: 31, green: 32, yellow: 33, cyan: 36, gray: 90, bold: 1 } as const
type Style = keyof typeof CODES

export function createPainter(color: boolean): (style: Style, text: string) => string {
  return (style, text) =>
    color ? `\u001b[${CODES[style]}m${text}\u001b[${style === 'bold' ? 22 : 39}m` : text
}

function statusStyle(status: number): Style {
  if (status === 0 || status >= 400) return 'red'
  if (status >= 300) return 'yellow'
  return 'green'
}

/** Box-drawn table; right-aligns every column after the first. */
export function renderTable(rows: string[][]): string {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)))
  const line = (left: string, middle: string, right: string) =>
    `${left}${widths.map((w) => '─'.repeat(w + 2)).join(middle)}${right}`
  const format = (row: string[]) =>
    `│${row.map((cell, column) => ` ${column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column])} `).join('│')}│`
  return [
    line('┌', '┬', '┐'),
    format(rows[0]),
    line('├', '┼', '┤'),
    ...rows.slice(1).map(format),
    line('└', '┴', '┘')
  ].join('\n')
}

export function createConsoleReporter({ write, color }: ConsoleReporterOptions) {
  const paint = createPainter(color)
  const out = (line = '') => write(`${line}\n`)

  return {
    start(meta: {
      collection: string
      environment?: string
      requests: number
      iterations: number
    }) {
      const env = meta.environment ? paint('gray', `  (environment: ${meta.environment})`) : ''
      out(`${paint('bold', 'shurikly run')} ${meta.collection}${env}`)
      out(
        paint(
          'gray',
          `${meta.requests} request${meta.requests === 1 ? '' : 's'}` +
            (meta.iterations > 1 ? `, ${meta.iterations} iterations` : '')
        )
      )
    },

    iteration(index: number, total: number) {
      if (total > 1) {
        out()
        out(paint('bold', `Iteration ${index + 1}/${total}`))
      }
    },

    item(item: RunItem) {
      out()
      out(`${paint(item.ok ? 'green' : 'red', '→')} ${itemLabel(item)}`)
      const status =
        item.status > 0
          ? paint(
              statusStyle(item.status),
              `${item.status}${item.statusText ? ` ${item.statusText}` : ''}`
            )
          : paint('red', 'no response')
      const stats =
        item.status > 0
          ? paint('gray', `  ${formatDuration(item.timeMs)}  ${formatBytes(item.sizeBytes)}`)
          : ''
      out(`  ${item.method} ${item.url}  ${status}${stats}`)
      if (item.error) out(`  ${paint('red', `! ${item.error}`)}`)
      for (const log of item.logs) {
        out(
          `  ${paint(log.level === 'error' || log.level === 'warn' ? 'yellow' : 'gray', `│ ${log.message}`)}`
        )
      }
      for (const test of item.tests) {
        if (test.passed) out(`  ${paint('green', '✓')} ${test.name}`)
        else
          out(
            `  ${paint('red', '✗')} ${test.name}${test.error ? paint('gray', ` — ${test.error}`) : ''}`
          )
      }
    },

    end(result: RunResult) {
      const { stats } = result
      out()
      const failed = (n: number) => (n > 0 ? paint('red', String(n)) : String(n))
      const table = renderTable([
        ['', 'executed', 'failed'],
        ['iterations', String(stats.iterations.total), String(stats.iterations.failed)],
        ['requests', String(stats.requests.total), String(stats.requests.failed)],
        ['tests', String(stats.tests.total), String(stats.tests.failed)]
      ])
      // Colour after layout so escape codes don't break the column widths.
      out(
        table
          .split('\n')
          .map((line) =>
            line.replace(/│ +(\d+) │$/, (match, n: string) => match.replace(n, failed(Number(n))))
          )
          .join('\n')
      )
      out(`total run duration: ${formatDuration(result.durationMs)}`)
      if (result.bailed) out(paint('yellow', 'Stopped at the first failure (--bail).'))

      const failures: string[] = []
      for (const iteration of result.iterations) {
        for (const item of iteration.items) {
          const where = `${itemLabel(item)}${result.iterations.length > 1 ? ` (iteration ${iteration.index + 1})` : ''}`
          if (item.error) failures.push(`${where}: ${item.error}`)
          else if (item.status >= 400)
            failures.push(
              `${where}: HTTP ${item.status}${item.statusText ? ` ${item.statusText}` : ''}`
            )
          for (const test of item.tests.filter((t) => !t.passed)) {
            failures.push(`${where}: ${test.name}${test.error ? ` — ${test.error}` : ''}`)
          }
        }
      }
      if (failures.length) {
        out()
        out(
          paint(
            'red',
            paint('bold', `${failures.length} failure${failures.length === 1 ? '' : 's'}:`)
          )
        )
        failures.forEach((failure, index) => out(`  ${index + 1}. ${failure}`))
      }
    },

    warning(text: string) {
      out(paint('yellow', `warning: ${text}`))
    }
  }
}
