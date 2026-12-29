import { describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'child_process'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { markdownToDocx, markdownToDocxBody, zipStore } from '../src/modules/api-studio/services/docxWriter'
import { splitReply } from '../src/features/assistant/suggested-request'
import { localOverview, localReply } from '../src/features/assistant/local-docs'
import { buildCurlBundle, withWatermarkMarkdown, WATERMARK } from '../src/modules/api-studio/services/collectionExport'
import { createEmptyRequest } from '../src/modules/api-studio/services/requestBuilder'
import type { ApiCollection } from '../shared/types/api-studio'

function collection(): ApiCollection {
  const get = { ...createEmptyRequest('List users'), method: 'GET' as const, url: 'https://api.example.com/users' }
  const post = {
    ...createEmptyRequest('Create user'),
    method: 'POST' as const,
    url: 'https://api.example.com/users',
    auth: { type: 'bearer' as const, bearerToken: 'super-secret-token' }
  }
  return { id: 'c1', name: 'Users API', description: '', folders: [], requests: [get, post] } as unknown as ApiCollection
}

// Windows has no `unzip`; the writer itself is the same on every OS.
const hasUnzip = !spawnSync('unzip', ['-v']).error

describe('docx writer', () => {
  it.skipIf(!hasUnzip)('writes a valid zip that unzip can list', () => {
    const bytes = markdownToDocx('# Title\n\nHello **world** and `code`.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\ncurl x\n```', {
      title: 'T',
      watermark: WATERMARK
    })
    const dir = mkdtempSync(join(tmpdir(), 'docx-'))
    const file = join(dir, 'out.docx')
    writeFileSync(file, bytes)
    const listing = execFileSync('unzip', ['-l', file]).toString()
    for (const part of ['[Content_Types].xml', 'word/document.xml', 'word/footer1.xml', 'word/styles.xml']) expect(listing).toContain(part)
    const footer = execFileSync('unzip', ['-p', file, 'word/footer1.xml']).toString()
    expect(footer).toContain(WATERMARK)
  })

  it('maps markdown blocks to styles and escapes XML', () => {
    const body = markdownToDocxBody('## A & B\n\n<tag> text\n\n1. first')
    expect(body).toContain('w:val="Heading2"')
    expect(body).toContain('A &amp; B')
    expect(body).toContain('&lt;tag&gt;')
    expect(body).toContain('1. ')
  })

  it.skipIf(!hasUnzip)('zipStore round-trips content', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zip-'))
    const file = join(dir, 'a.zip')
    writeFileSync(file, zipStore([{ name: 'x.txt', data: 'héllo' }]))
    expect(execFileSync('unzip', ['-p', file, 'x.txt']).toString()).toBe('héllo')
  })
})

describe('assistant documents', () => {
  it('reads document blocks', () => {
    const parts = splitReply('Here:\n~~~document\n# API\n```bash\ncurl x\n```\n~~~')
    expect(parts).toEqual([{ kind: 'text', text: 'Here:\n' }, { kind: 'document', markdown: '# API\n```bash\ncurl x\n```' }])
  })

  it('builds an offline overview and document without leaking secrets', () => {
    const c = collection()
    const overview = localOverview(c)
    expect(overview).toContain('# Users API')
    expect(overview).toContain('https://api.example.com')
    expect(overview).toContain('bearer')
    expect(overview).not.toContain('super-secret-token')
    const reply = localReply('document', c, 'no provider')
    const parts = splitReply(reply)
    expect(parts.some((p) => p.kind === 'document')).toBe(true)
    expect(reply).not.toContain('super-secret-token')
    expect(splitReply(localReply('overview', c, 'x')).some((p) => p.kind === 'overview')).toBe(true)
  })
})

describe('exports', () => {
  it('watermarks markdown once and cURL bundles', () => {
    const md = withWatermarkMarkdown('# A')
    expect(md).toContain(WATERMARK)
    expect(withWatermarkMarkdown(md)).toBe(md)
    const curl = buildCurlBundle(collection())
    expect(curl).toContain(WATERMARK)
    expect(curl).toContain("curl")
    expect(curl).toContain('https://api.example.com/users')
  })
})
