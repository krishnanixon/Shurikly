/**
 * JUnit XML, the format CI systems (GitHub Actions test reporters, GitLab, Jenkins, Azure) read.
 * One <testsuite> per request and iteration. Each test script assertion is a <testcase>, plus
 * one "request" case that fails when the request itself failed (network error or HTTP 4xx/5xx).
 */
import type { RunItem, RunResult } from '../types'
import { itemLabel } from '../types'

// XML 1.0 forbids most control characters even when escaped.
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(3)
}

function requestCase(
  item: RunItem,
  classname: string
): { xml: string; failure: boolean; error: boolean } {
  const name = `${item.method} ${item.url}`
  const open = `    <testcase name="${escapeXml(`request: ${name}`)}" classname="${escapeXml(classname)}" time="${seconds(item.timeMs)}"`
  if (item.error && item.status === 0) {
    return {
      xml: `${open}>\n      <error message="${escapeXml(item.error)}" type="RequestError">${escapeXml(item.error)}</error>\n    </testcase>`,
      failure: false,
      error: true
    }
  }
  if (item.status >= 400) {
    const message = `HTTP ${item.status}${item.statusText ? ` ${item.statusText}` : ''}`
    return {
      xml: `${open}>\n      <failure message="${escapeXml(message)}" type="HttpStatus">${escapeXml(message)}</failure>\n    </testcase>`,
      failure: true,
      error: false
    }
  }
  if (item.error) {
    return {
      xml: `${open}>\n      <failure message="${escapeXml(item.error)}" type="ResponseError">${escapeXml(item.error)}</failure>\n    </testcase>`,
      failure: true,
      error: false
    }
  }
  return { xml: `${open}/>`, failure: false, error: false }
}

export function renderJunitReport(result: RunResult): string {
  const multipleIterations = result.iterations.length > 1
  const suites: string[] = []
  let totalTests = 0
  let totalFailures = 0
  let totalErrors = 0

  for (const iteration of result.iterations) {
    for (const item of iteration.items) {
      const label =
        itemLabel(item) + (multipleIterations ? ` [iteration ${iteration.index + 1}]` : '')
      const classname = [result.collection.name, ...item.folderPath, item.name].join('.')
      const cases: string[] = []
      const request = requestCase(item, classname)
      cases.push(request.xml)
      let failures = request.failure ? 1 : 0
      const errors = request.error ? 1 : 0
      for (const test of item.tests) {
        const open = `    <testcase name="${escapeXml(test.name)}" classname="${escapeXml(classname)}" time="0.000"`
        if (test.passed) {
          cases.push(`${open}/>`)
        } else {
          failures++
          const message = test.error ?? 'Assertion failed'
          cases.push(
            `${open}>\n      <failure message="${escapeXml(message)}" type="AssertionFailure">${escapeXml(message)}</failure>\n    </testcase>`
          )
        }
      }
      const logs = item.logs.length
        ? `\n    <system-out>${escapeXml(item.logs.map((log) => `[${log.level}] ${log.message}`).join('\n'))}</system-out>`
        : ''
      totalTests += cases.length
      totalFailures += failures
      totalErrors += errors
      suites.push(
        `  <testsuite name="${escapeXml(label)}" tests="${cases.length}" failures="${failures}" errors="${errors}" skipped="0" time="${seconds(item.timeMs)}" timestamp="${escapeXml(result.startedAt)}">\n${cases.join('\n')}${logs}\n  </testsuite>`
      )
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${escapeXml(result.collection.name)}" tests="${totalTests}" failures="${totalFailures}" errors="${totalErrors}" time="${seconds(result.durationMs)}">`,
    ...suites,
    '</testsuites>',
    ''
  ].join('\n')
}
