import { collectEnvValues, scrubEnvValues } from '@shared/lib/ai-env-guard'
import { workspaceStore } from '../infra/workspace-store'
import type { AIChatMessage } from './types'

/** Throws if the workspace can't be read: sending unchecked text is not an acceptable fallback. */
export function withoutEnvValues(messages: AIChatMessage[]): AIChatMessage[] {
  let values
  try {
    const { payload } = workspaceStore.load()
    values = payload ? collectEnvValues(JSON.parse(payload)) : []
  } catch {
    throw new Error('The AI request was not sent: your environments could not be read, so their values could not be removed.')
  }
  return messages.map((m) => ({ ...m, content: scrubEnvValues(m.content, values) }))
}
