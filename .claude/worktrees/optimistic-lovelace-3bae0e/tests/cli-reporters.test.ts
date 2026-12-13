import { describe, expect, it } from 'vitest'
import { createConsoleReporter, renderTable } from '../cli/reporters/console'
import { renderJsonReport } from '../cli/reporters/json'
import { escapeXml, renderJunitReport } from '../cli/reporters/junit'
import { escapeHtml, renderHtmlReport } from '../cli/reporters/html'
import { computeStats, type RunIteration, type RunResult } from '../cli/types'
import { createMasker, displayUrl } from '../cli/run'
import type { ApiRequest, ResolvedHttpRequest } from '@shared/types/api-studio'

const iterations: RunIteration[] = [
  {
    index: 0,
    data: { name: 'Ada' },
    items: [
      {
        iteration: 0,
        requestId: 'r1',
        name: 'List <users>',
        folderPath: ['Users'],
        method: 'GET',
        url: 'https://api.test/users?q=a&b',
        ok: true,
        status: 200,
        statusText: 'OK',
        timeMs: 12,
        sizeBytes: 2048,
        tests: [{ name: 'status is 200', passed: true }],
        logs: [{ level: 'log', message: 'hello' }]
      },
      {
        iteration: 0,
        requestId: 'r2',
        name: 'Create',
        folderPath: [],
        method: 'POST',
        url: 'https://api.test/users',
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        timeMs: 30,
        sizeBytes: 10,
        tests: [
          { name: 'created', passed: false, error: 'expected 500 to equal 201 & "more"' },
          { name: 'has id', passed: true }
        ],
        logs: []
      },
      {
        iteration: 0,
        requestId: 'r3',
        name: 'Down',
        folderPath: [],
        method: 'GET',
        url: 'https://down.test/',
        ok: false,
        status: 0,
        statusText: '',
        timeMs: 0,
        sizeBytes: 0,
        error: 'connect ECONNREFUSED',
        tests: [],
        logs: []
      }
    ]
  }
]

const result: RunResult = {
  collection: { name: 'Demo & Co', path: '/tmp/demo' },
  environment: 'Staging',
  startedAt: '2026-10-17T10:00:00.000Z',
  durationMs: 1500,
  iterations,
  stats: computeStats(iterations),
  bailed: false,
  warnings: ['Secret variable "token" has no value']
}

describe('computeStats', () => {
  it('counts requests, tests and failed iterations', () => {
    expect(result.stats).toEqual({
      iterations: { total: 1, failed: 1 },
      requests: { total: 3, failed: 2 },
      tests: { total: 3, failed: 1 }
    })
  })
})

describe('console reporter', () => {
  it('prints each request, the summary table and the failures without colour codes', () => {
    let out = ''
    const reporter = createConsoleReporter({ write: (t) => (out += t), color: false })
    reporter.start({ collection: 'Demo & Co', environment: 'Staging', requests: 3, iterations: 1 })
    reporter.warning(result.warnings[0])
    reporter.iteration(0, 1)
    for (const item of iterations[0].items) reporter.item(item)
    reporter.end(result)

    expect(out).not.toContain('\u001b[')
    expect(out).toContain('shurikly run Demo & Co  (environment: Staging)')
    expect(out).toContain('warning: Secret variable "token" has no value')
    expect(out).toContain('→ Users / List <users>')
    expect(out).toContain('  GET https://api.test/users?q=a&b  200 OK  12 ms  2.0 KB')
    expect(out).toContain('  │ hello')
    expect(out).toContain('  ✓ status is 200')
    expect(out).toContain('  ✗ created — expected 500 to equal 201')
    expect(out).toContain('  GET https://down.test/  no response')
    expect(out).toContain('  ! connect ECONNREFUSED')
    expect(out).toContain('│ requests   │        3 │      2 │')
    expect(out).toContain('│ tests      │        3 │      1 │')
    expect(out).toContain('total run duration: 1.50 s')
    expect(out).toContain('3 failures:')
    expect(out).toContain('  1. Create: HTTP 500 Internal Server Error')
    expect(out).toContain('  3. Down: connect ECONNREFUSED')
  })

  it('colours output when asked', () => {
    let out = ''
    const reporter = createConsoleReporter({ write: (t) => (out += t), color: true })
    reporter.item(iterations[0].items[0])
    expect(out).toContain('\u001b[32m200 OK\u001b[39m')
  })

  it('draws aligned tables', () => {
    expect(
      renderTable([
        ['', 'n'],
        ['abc', '10']
      ])
    ).toBe(
      ['┌─────┬────┐', '│     │  n │', '├─────┼────┤', '│ abc │ 10 │', '└─────┴────┘'].join('\n')
    )
  })
})

describe('JSON reporter', () => {
  it('writes the full result with the tool version', () => {
    const parsed = JSON.parse(renderJsonReport(result))
    expect(parsed.tool).toEqual({ name: 'shurikly', version: 'dev' })
    expect(parsed.stats).toEqual(result.stats)
    expect(parsed.iterations[0].items).toHaveLength(3)
    expect(parsed.iterations[0].data).toEqual({ name: 'Ada' })
  })
})

describe('JUnit reporter', () => {
  const xml = renderJunitReport(result)

  it('writes one suite per request with a request case plus one case per test', () => {
    expect(xml.split('\n').slice(0, 2)).toEqual([
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<testsuites name="Demo &amp; Co" tests="6" failures="2" errors="1" time="1.500">'
    ])
    expect(xml).toContain(
      '<testsuite name="Users / List &lt;users&gt;" tests="2" failures="0" errors="0"'
    )
    expect(xml).toContain('classname="Demo &amp; Co.Users.List &lt;users&gt;"')
    expect(xml).toContain('<system-out>[log] hello</system-out>')
    expect(xml).toContain('<failure message="HTTP 500 Internal Server Error" type="HttpStatus">')
    expect(xml).toContain(
      '<failure message="expected 500 to equal 201 &amp; &quot;more&quot;" type="AssertionFailure">'
    )
    expect(xml).toContain('<testsuite name="Down" tests="1" failures="0" errors="1"')
    expect(xml).toContain('<error message="connect ECONNREFUSED" type="RequestError">')
    expect(xml.trimEnd().endsWith('</testsuites>')).toBe(true)
  })

  it('labels suites by iteration when there are several', () => {
    const two = renderJunitReport({
      ...result,
      iterations: [iterations[0], { ...iterations[0], index: 1 }]
    })
    expect(two).toContain('name="Down [iteration 2]"')
  })

  it('escapes XML and drops characters XML cannot hold', () => {
    expect(escapeXml('a<b>&"\'\u0001c')).toBe('a&lt;b&gt;&amp;&quot;&apos;c')
  })
})

describe('HTML reporter', () => {
  const html = renderHtmlReport(result)

  it('is one self-contained page', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<script|<link|src=|https?:\/\/(?!api\.test|down\.test)/)
    expect(html).toContain('<title>Demo &amp; Co — Shurikly run</title>')
    expect(html).toContain('Failed</span>')
    expect(html).toContain('environment Staging')
  })

  it('escapes names, URLs and errors, and opens failed requests', () => {
    expect(html).toContain('Users / List &lt;users&gt;')
    expect(html).toContain('https://api.test/users?q=a&amp;b')
    expect(html).toContain('expected 500 to equal 201 &amp; &quot;more&quot;')
    expect(html).not.toContain('<users>')
    expect(html.match(/<details open>/g)).toHaveLength(2)
  })

  it('escapes HTML', () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;')
  })
})

describe('report safety', () => {
  it('masks secret values', () => {
    const mask = createMasker(['s3cr3t-token', 'abc', ''])
    expect(mask('Bearer s3cr3t-token sent; abc kept')).toBe('Bearer [REDACTED] sent; abc kept')
  })

  it('hides URL passwords, API keys in the query and sensitive parameters', () => {
    const request = {
      url: '',
      auth: { type: 'apiKey', apiKeyName: 'key', apiKeyValue: 'k', apiKeyLocation: 'query' }
    } as ApiRequest
    const resolved = {
      url: 'https://user:pw@api.test/items',
      params: { key: 'k', page: '2', access_token: 't' }
    } as unknown as ResolvedHttpRequest
    expect(displayUrl(request, resolved)).toBe(
      'https://user:%5BREDACTED%5D@api.test/items?key=%5BREDACTED%5D&page=2&access_token=%5BREDACTED%5D'
    )
  })
})
