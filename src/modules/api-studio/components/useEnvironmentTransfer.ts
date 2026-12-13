import { useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { useApiStudioStore } from '../stores/apiStudioStore'
import { downloadBlob } from '../services/download'
import { exportEnvironmentJson, parseEnvironmentJson } from '../services/environment'
import type { ApiEnvironment } from '../types/api.types'

const safeFileName = (name: string) => name.replace(/[^\w.-]+/g, '_') || 'environment'

/** Shared import/export logic for the environment dialog and sidebar panel. */
export function useEnvironmentTransfer(onImported?: (lastId: string) => void) {
  const createEnvironment = useApiStudioStore((s) => s.createEnvironment)
  const updateEnvironmentVariables = useApiStudioStore((s) => s.updateEnvironmentVariables)
  const inputRef = useRef<HTMLInputElement>(null)

  const importFile = useCallback(
    async (file: File) => {
      try {
        const parsed = parseEnvironmentJson(await file.text(), file.name.replace(/\.json$/i, ''))
        // Read live state so names stay unique across a multi-environment import.
        const taken = new Set(useApiStudioStore.getState().environments.map((e) => e.name))
        let lastId = ''
        for (const { name, variables } of parsed) {
          let unique = name
          for (let n = 2; taken.has(unique); n++) unique = `${name} (${n})`
          taken.add(unique)
          const env = createEnvironment(unique)
          updateEnvironmentVariables(env.id, variables)
          lastId = env.id
        }
        onImported?.(lastId)
        toast.success(`Imported ${parsed.length} environment${parsed.length === 1 ? '' : 's'}`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Import failed')
      }
    },
    [createEnvironment, updateEnvironmentVariables, onImported]
  )

  const exportOne = useCallback((env: Pick<ApiEnvironment, 'name' | 'variables'>) => {
    downloadBlob(exportEnvironmentJson(env), `${safeFileName(env.name)}.postman_environment.json`, 'application/json')
  }, [])

  const openPicker = useCallback(() => inputRef.current?.click(), [])

  return { inputRef, importFile, exportOne, openPicker }
}
