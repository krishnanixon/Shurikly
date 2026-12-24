import { describe, expect, it, vi } from 'vitest'
import { collectEnvValues, scrubEnvValues } from '@shared/lib/ai-env-guard'
import { collectionContext } from '../src/features/assistant/collection-context'
import { splitReply, toApiRequest } from '../src/features/assistant/suggested-request'
import type { ApiCollection } from '@shared/types/api-studio'

vi.mock('../electron/main/infra/usage-tracker.service', () => ({ recordUsage: () => {} }))
const { claudeArgs, claudeEnv, toPrompt } = await import('../electron/main/ai/providers/claude-code.provider')

describe('environment values never reach the AI', () => {
  const workspace = {
    state: {
      environments: [{ name: 'Local', variables: [{ key: 'token', value: 's3cr3t-value' }, { key: 'base', value: 'https://api.acme.io' }, { key: 'debug', value: 'true' }] }],
      collections: [{ variables: [{ key: 'tenant', value: 'acme-corp' }] }]
    }
  }

  it('replaces every saved value, including encoded forms, with its name', () => {
    const text = scrubEnvValues(
      'GET https://api.acme.io/u?x=https%3A%2F%2Fapi.acme.io token s3cr3t-value for acme-corp, debug true',
      collectEnvValues(workspace)
    )
    expect(text).toBe('GET {{base}}/u?x={{base}} token {{token}} for {{tenant}}, debug true')
  })
})

describe('collection questions', () => {
  it('includes text documents, and withholds secret and binary files', () => {
    const doc = (name: string, extra: object) => ({ id: name, name, mimeType: 'text/plain', size: 1, createdAt: '', updatedAt: '', ...extra })
    const context = collectionContext({
      id: 'c', name: 'Shop', description: '', folders: [], createdAt: '', updatedAt: '',
      requests: [],
      documents: [
        doc('guide.md', { text: 'Orders expire after a day.' }),
        doc('.env.local', { text: 'KEY=abc' }),
        doc('spec.pdf', { mimeType: 'application/pdf', dataBase64: 'AA==' })
      ]
    } as ApiCollection)
    expect(context.text).toContain('Orders expire after a day.')
    expect(context.text).not.toContain('KEY=abc')
    expect(context.unread).toEqual(['.env.local', 'spec.pdf'])
  })
})

describe('Claude Code provider', () => {
  it('runs without tools or project settings, and without the app environment secrets', () => {
    const args = claudeArgs('sys')
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('')
    expect(args).toContain('--strict-mcp-config')
    expect(claudeEnv({ HOME: '/h', PATH: '/bin', OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'y', DB_PASSWORD: 'z' })).toEqual({ HOME: '/h', PATH: '/bin' })
  })

  it('keeps the conversation in order', () => {
    const { prompt } = toPrompt([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }])
    expect(prompt).toContain('User: a\n\nAssistant: b\n\nUser: c')
  })
})

describe('suggested requests', () => {
  it('turns an api block into a request and leaves bad blocks as text', () => {
    const parts = splitReply('Try:\n```api\n{"method":"post","url":"{{base}}/x","body":{"a":1}}\n```\n```api\nnope\n```')
    expect(parts.map((p) => p.kind)).toEqual(['text', 'api', 'text'])
    const request = toApiRequest(parts[1].kind === 'api' ? parts[1].request : {})
    expect([request.method, request.url, request.body.type]).toEqual(['POST', '{{base}}/x', 'json'])
  })
})

describe('chat actions', () => {
  it('reads check and overview blocks, keeping code samples inside an overview', () => {
    const parts = splitReply('~~~overview\n# Shop\n```bash\ncurl x\n```\n~~~\n```check\n{"name":"Get order","method":"GET"}\n```')
    expect(parts).toEqual([
      { kind: 'overview', markdown: '# Shop\n```bash\ncurl x\n```' },
      { kind: 'check', target: { name: 'Get order', method: 'GET' } }
    ])
  })
})
