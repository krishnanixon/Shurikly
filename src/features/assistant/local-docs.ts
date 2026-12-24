import type { ApiCollection } from '@shared/types/api-studio'
import { redactCollection, redactText } from '@shared/lib/redact-secrets'
import { buildCollectionMarkdown } from '@/modules/api-studio/services/collectionDocument'
import { DEFAULT_DOC_OPTIONS } from '@/modules/api-studio/services/collectionExport'

/** What a quick action asks for; used to answer without an AI provider. */
export type AssistantIntent = 'overview' | 'document'

function origin(url: string): string | null {
  const m = /^(?:\{\{[^}]+\}\}|https?:\/\/[^/?#\s]+)/i.exec(url.trim())
  return m ? m[0] : null
}

/** An overview built from the collection's own data, with no AI involved. Secrets are masked. */
export function localOverview(collection: ApiCollection): string {
  const safe = redactCollection(collection)
  const folders = new Map(safe.folders.map((f) => [f.id, f.name]))
  const bases = [...new Set(safe.requests.map((r) => origin(r.url)).filter((v): v is string => Boolean(v)))]
  const auths = [...new Set([safe.auth?.type, ...safe.requests.map((r) => r.auth?.type)].filter((t) => Boolean(t) && t !== 'none' && t !== 'inherit') as string[])]
  const groups = new Map<string, string[]>()
  for (const r of safe.requests) {
    const group = (r.folderId && folders.get(r.folderId)) || 'General'
    groups.set(group, [...(groups.get(group) ?? []), `- \`${r.requestType === 'graphql' ? 'GQL' : r.method}\` **${r.name}** — \`${r.url}\``])
  }
  const intro = redactText(safe.description ?? '').split(/\n\s*\n/)[0]?.trim()
  return [
    `# ${safe.name}`,
    intro && !intro.startsWith('#') ? intro : `${safe.name} contains ${safe.requests.length} request${safe.requests.length === 1 ? '' : 's'} in ${safe.folders.length} folder${safe.folders.length === 1 ? '' : 's'}.`,
    bases.length ? `## Base URLs\n${bases.map((b) => `- \`${b}\``).join('\n')}` : '',
    `## Authentication\n${auths.length ? auths.map((a) => `- ${a}`).join('\n') : '- None configured'}`,
    safe.requests.length ? `## Endpoints\n${[...groups].map(([g, lines]) => `### ${g}\n${lines.join('\n')}`).join('\n\n')}` : '',
    (collection.documents ?? []).length ? `## Documents\n${(collection.documents ?? []).map((d) => `- ${d.name}`).join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Full structured API document, with no AI involved. Secrets are masked. */
export function localDocument(collection: ApiCollection): string {
  return buildCollectionMarkdown(redactCollection(collection), DEFAULT_DOC_OPTIONS)
}

/** A reply the assistant can show when no AI provider answered. */
export function localReply(intent: AssistantIntent, collection: ApiCollection, reason: string): string {
  const note = `AI isn’t available right now (${reason}), so this was generated from the collection’s own data.`
  return intent === 'overview' ? `${note}\n\n~~~overview\n${localOverview(collection)}\n~~~` : `${note}\n\n~~~document\n${localDocument(collection)}\n~~~`
}

/** Prompts used by quick actions in the assistant and the collection overview. */
export const PROMPTS: Record<AssistantIntent | 'summary' | 'errors' | 'auth', string> = {
  summary: 'Summarize this collection: what the API does, its main resources and how to call it.',
  document:
    'Write complete API documentation for this collection in Markdown: introduction, authentication, then every endpoint with method, URL, parameters, request body, example response and errors. Return it as a document block.',
  overview:
    'Write an updated overview for this collection from its requests and documents: purpose, base URLs, authentication, main endpoints grouped by area, and notable errors. Return it as an overview block.',
  errors: 'Check for errors and problems: the open request and its response, and mistakes or gaps in this collection’s requests.',
  auth: 'How does authentication work in this collection, and what do I need to set up to call it?'
}

