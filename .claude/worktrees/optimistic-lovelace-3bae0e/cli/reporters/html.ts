/** A single self-contained HTML page (inline CSS, no scripts, no external requests). */
import type { RunItem, RunResult } from '../types'
import { itemLabel } from '../types'
import { VERSION } from '../version'
import { formatBytes, formatDuration } from './format'

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const STYLE = `
:root{--bg:#f7f7f8;--panel:#fff;--text:#18181b;--muted:#6b7280;--border:#e4e4e7;--pass:#15803d;--fail:#b91c1c;--warn:#b45309;--code:#f4f4f5}
@media (prefers-color-scheme:dark){:root{--bg:#0f0f12;--panel:#18181c;--text:#f4f4f5;--muted:#a1a1aa;--border:#2e2e35;--pass:#4ade80;--fail:#f87171;--warn:#fbbf24;--code:#232329}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:16px;margin:32px 0 8px}
.meta{color:var(--muted);margin:0 0 20px}
.verdict{display:inline-block;font-weight:600;padding:2px 10px;border-radius:999px;border:1px solid currentColor;margin-left:8px;font-size:13px;vertical-align:middle}
.pass{color:var(--pass)}.fail{color:var(--fail)}.warn{color:var(--warn)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px 14px}
.card b{display:block;font-size:22px}
.card span{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.04em}
details{background:var(--panel);border:1px solid var(--border);border-radius:10px;margin:8px 0}
summary{cursor:pointer;padding:10px 14px;display:flex;gap:12px;align-items:baseline;flex-wrap:wrap}
summary .name{font-weight:600;flex:1 1 240px;min-width:0;overflow-wrap:anywhere}
summary .stat{color:var(--muted);font-variant-numeric:tabular-nums}
.body{padding:0 14px 12px;border-top:1px solid var(--border)}
code{background:var(--code);padding:1px 5px;border-radius:4px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
ul{list-style:none;padding:0;margin:10px 0 0}
li{padding:2px 0}
pre{background:var(--code);padding:8px 10px;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
footer{margin-top:40px;color:var(--muted);font-size:12px}
`

function card(label: string, value: string, className = ''): string {
  return `<div class="card"><b class="${className}">${escapeHtml(value)}</b><span>${escapeHtml(label)}</span></div>`
}

function renderItem(item: RunItem): string {
  const status =
    item.status > 0
      ? `${item.status}${item.statusText ? ` ${item.statusText}` : ''}`
      : 'no response'
  const statusClass =
    item.status === 0 || item.status >= 400 ? 'fail' : item.status >= 300 ? 'warn' : 'pass'
  const tests = item.tests
    .map(
      (test) =>
        `<li class="${test.passed ? 'pass' : 'fail'}">${test.passed ? '✓' : '✗'} ${escapeHtml(test.name)}${
          test.error ? ` <span class="meta">— ${escapeHtml(test.error)}</span>` : ''
        }</li>`
    )
    .join('')
  const logs = item.logs.length
    ? `<pre>${escapeHtml(item.logs.map((log) => `[${log.level}] ${log.message}`).join('\n'))}</pre>`
    : ''
  const error = item.error ? `<p class="fail">${escapeHtml(item.error)}</p>` : ''
  return `<details${item.ok ? '' : ' open'}>
<summary><span class="${item.ok ? 'pass' : 'fail'}">${item.ok ? '✓' : '✗'}</span><span class="name">${escapeHtml(itemLabel(item))}</span><span class="${statusClass}">${escapeHtml(status)}</span><span class="stat">${escapeHtml(formatDuration(item.timeMs))}</span><span class="stat">${escapeHtml(formatBytes(item.sizeBytes))}</span></summary>
<div class="body"><p><code>${escapeHtml(item.method)} ${escapeHtml(item.url)}</code></p>${error}${tests ? `<ul>${tests}</ul>` : '<p class="meta">No tests.</p>'}${logs}</div>
</details>`
}

export function renderHtmlReport(result: RunResult): string {
  const { stats } = result
  const failed = stats.requests.failed > 0 || stats.tests.failed > 0
  const iterations = result.iterations
    .map((iteration) => {
      const heading =
        result.iterations.length > 1
          ? `<h2>Iteration ${iteration.index + 1}${
              iteration.data
                ? ` <span class="meta">${escapeHtml(JSON.stringify(iteration.data))}</span>`
                : ''
            }</h2>`
          : '<h2>Requests</h2>'
      return heading + iteration.items.map(renderItem).join('\n')
    })
    .join('\n')
  const warnings = result.warnings.length
    ? `<h2>Warnings</h2><ul>${result.warnings.map((w) => `<li class="warn">${escapeHtml(w)}</li>`).join('')}</ul>`
    : ''

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(result.collection.name)} — Shurikly run</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escapeHtml(result.collection.name)}<span class="verdict ${failed ? 'fail' : 'pass'}">${failed ? 'Failed' : 'Passed'}</span></h1>
<p class="meta">${escapeHtml(new Date(result.startedAt).toUTCString())} · ${escapeHtml(formatDuration(result.durationMs))}${
    result.environment ? ` · environment ${escapeHtml(result.environment)}` : ''
  }${result.bailed ? ' · stopped at the first failure' : ''}</p>
<div class="cards">
${card('Iterations', String(stats.iterations.total))}
${card('Requests', String(stats.requests.total))}
${card('Failed requests', String(stats.requests.failed), stats.requests.failed ? 'fail' : 'pass')}
${card('Tests', String(stats.tests.total))}
${card('Failed tests', String(stats.tests.failed), stats.tests.failed ? 'fail' : 'pass')}
</div>
${warnings}
${iterations}
<footer>Generated by Shurikly ${escapeHtml(VERSION)} command-line runner.</footer>
</main>
</body>
</html>
`
}
