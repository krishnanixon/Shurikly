/**
 * Keeps environment variable values out of AI requests: every occurrence of a value saved in any
 * environment or collection variable is replaced by its `{{name}}` placeholder before text is sent.
 */
export interface EnvValue {
  key: string
  value: string
}

/** Too short or too generic to identify, and replacing them would garble ordinary text. */
const HARMLESS = /^(true|false|null|undefined|\d{1,5})$/i
const MIN_LENGTH = 4

/** Every `variables: [{ key, value }]` list anywhere in the saved workspace. */
export function collectEnvValues(workspace: unknown): EnvValue[] {
  const found: EnvValue[] = []
  const visit = (node: unknown, depth: number): void => {
    if (depth > 12 || !node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, depth + 1))
      return
    }
    for (const [name, child] of Object.entries(node)) {
      if (name === 'variables' && Array.isArray(child)) {
        for (const v of child as Array<{ key?: unknown; value?: unknown }>) {
          if (typeof v?.key === 'string' && typeof v.value === 'string') found.push({ key: v.key.trim(), value: v.value })
        }
      } else visit(child, depth + 1)
    }
  }
  visit(workspace, 0)
  return found
}

export function scrubEnvValues(text: string, values: EnvValue[]): string {
  const forms: Array<[string, string]> = []
  for (const { key, value } of values) {
    const trimmed = value.trim()
    if (trimmed.length < MIN_LENGTH || HARMLESS.test(trimmed)) continue
    // The same value may appear inside JSON or a query string.
    for (const form of new Set([trimmed, JSON.stringify(trimmed).slice(1, -1), encodeURIComponent(trimmed)])) {
      forms.push([form, `{{${key || 'variable'}}}`])
    }
  }
  // Longest first, so a base URL doesn't leave the rest of a longer value behind.
  forms.sort((a, b) => b[0].length - a[0].length)
  return forms.reduce((out, [form, placeholder]) => out.split(form).join(placeholder), text)
}
