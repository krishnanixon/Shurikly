import { useRef } from 'react'
import { Plus, Trash2, Paperclip, Lock, LockOpen } from 'lucide-react'
import { isSecretFormField } from '@shared/lib/collection-files/secrets'
import { v4 as uuidv4 } from 'uuid'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'
import type { FormDataField } from '../../types/api.types'
import { ExpandableField } from '../ExpandableField'

interface FormDataTableProps {
  fields: FormDataField[]
  onChange: (fields: FormDataField[]) => void
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function FormDataTable({ fields, onChange }: FormDataTableProps) {
  const latest = useRef(fields)
  latest.current = fields

  function update(id: string, patch: Partial<FormDataField>) {
    const next = fields.map((f) => (f.id === id ? { ...f, ...patch } : f))
    const last = next[next.length - 1]
    if (last && last.key.trim()) next.push(emptyField())
    onChange(next)
  }

  function remove(id: string) {
    const next = fields.filter((f) => f.id !== id)
    onChange(next.length > 0 ? next : [emptyField()])
  }

  async function pickFile(id: string, file: File | undefined) {
    if (!file) return
    const base64 = await fileToBase64(file)
    // Read the latest fields: they may have changed while the file was being read.
    const current = latest.current
    const next = current.map((f) =>
      f.id === id ? { ...f, fileName: file.name, fileContentType: file.type, fileBase64: base64, value: file.name } : f
    )
    const last = next[next.length - 1]
    if (last && last.key.trim()) next.push(emptyField())
    onChange(next)
  }

  function setType(field: FormDataField, type: FormDataField['type']) {
    if (type === field.type) return
    if (type === 'text') {
      update(field.id, { type, value: '', fileName: undefined, fileBase64: undefined, fileContentType: undefined })
    } else {
      update(field.id, { type, value: '', fileContentType: undefined, secret: undefined })
    }
  }

  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      <div className="grid grid-cols-[24px_1fr_1fr_140px_84px_28px_32px] gap-2 bg-muted/40 px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <span />
        <span>Key</span>
        <span>Value</span>
        <span>Content-Type</span>
        <span>Type</span>
        <span />
        <span />
      </div>
      {fields.map((field) => (
        <div key={field.id} className="grid grid-cols-[24px_1fr_1fr_140px_84px_28px_32px] items-start gap-2 px-2.5 py-1.5">
          <input
            type="checkbox"
            checked={field.enabled}
            onChange={(e) => update(field.id, { enabled: e.target.checked })}
            className="mt-2 h-3.5 w-3.5 rounded border-border accent-primary"
          />
          <ExpandableField
            value={field.key}
            onChange={(key) => update(field.id, { key })}
            placeholder="Key"
            compact
            className={cn(!field.enabled && 'opacity-50')}
          />
          {field.type === 'file' ? (
            <label
              className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-border px-2 text-xs text-muted-foreground hover:bg-accent"
              title={
                field.fileName && !field.fileBase64
                  ? 'File contents are not stored in the workspace. Choose the file again before sending.'
                  : undefined
              }
            >
              <Paperclip className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {field.fileName
                  ? field.fileBase64
                    ? field.fileName
                    : `${field.fileName} (re-attach)`
                  : 'Choose file'}
              </span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // lets the same file be picked again
                  void pickFile(field.id, file)
                }}
              />
            </label>
          ) : (
            <ExpandableField
              value={field.value}
              onChange={(value) => update(field.id, { value })}
              placeholder="Value"
              compact
              className={cn(!field.enabled && 'opacity-50')}
            />
          )}
          <input
            list="form-part-content-types"
            value={field.fileContentType ?? ''}
            onChange={(e) => update(field.id, { fileContentType: e.target.value || undefined })}
            placeholder={field.type === 'file' ? 'auto' : 'text/plain'}
            aria-label="Part Content-Type"
            className={cn(
              'h-7 w-full min-w-0 rounded-md border border-border bg-transparent px-2 text-xs outline-none focus:ring-2 focus:ring-ring/40',
              !field.enabled && 'opacity-50'
            )}
          />
          <select
            value={field.type}
            onChange={(e) => setType(field, e.target.value as FormDataField['type'])}
            aria-label="Field type"
            className="h-7 rounded-md border border-border bg-transparent px-1.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring/40"
          >
            <option value="text">Text</option>
            <option value="file">File</option>
          </select>
          {field.type === 'text' ? (
            <button
              type="button"
              onClick={() => update(field.id, { secret: !isSecretFormField(field) })}
              title={isSecretFormField(field) ? 'Secret: value stays on this machine' : 'Mark value as secret (kept out of collection folders)'}
              aria-label="Toggle secret"
              className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
            >
              {isSecretFormField(field) ? <Lock className="h-3.5 w-3.5 text-primary" /> : <LockOpen className="h-3.5 w-3.5" />}
            </button>
          ) : (
            <span />
          )}
          <Button variant="ghost" size="icon" className="mt-0.5 h-7 w-7" onClick={() => remove(field.id)}>
            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        </div>
      ))}
      <datalist id="form-part-content-types">
        {['application/json', 'application/xml', 'text/plain', 'text/html', 'text/csv', 'application/pdf', 'application/octet-stream', 'image/png', 'image/jpeg'].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <button
        type="button"
        onClick={() => onChange([...fields, emptyField()])}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" /> Add field
      </button>
    </div>
  )
}

function emptyField(): FormDataField {
  return { id: uuidv4(), key: '', value: '', enabled: true, type: 'text' }
}
