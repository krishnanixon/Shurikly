import * as yaml from 'js-yaml'
import { CORE_SCHEMA, FAILSAFE_SCHEMA, load, type Type } from 'js-yaml'

// Exported by the package, but missing from its type definitions.
const { types } = yaml as unknown as { types: Record<'null' | 'bool' | 'merge', Type> }

/** YAML from outside the app: an API description, an export from another tool. Dates stay text. */
export function loadYaml(text: string): unknown {
  return load(text, { schema: CORE_SCHEMA.extend({ implicit: [types.merge] }) })
}

/** Only `true`/`false` and `null` are special; `1.10` and `2024-01-01` stay exactly as written. */
const TEXT_SCHEMA = FAILSAFE_SCHEMA.extend({ implicit: [types.null, types.bool, types.merge] })

export function loadYamlAsText(text: string): unknown {
  return load(text, { schema: TEXT_SCHEMA })
}
