import { v4 as uuidv4 } from 'uuid'
import { Sparkles } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { Button } from '@/shared/components/ui/button'
import { Spinner } from '@/shared/components/ui/spinner'
import { KeyValueTable } from '../KeyValueTable'
import { FormDataTable } from './FormDataTable'
import { RequestCodeEditor } from '../RequestCodeEditor'
import { useRef, useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import { formatXml } from '../../services/formatXml'
import { parseUrlEncoded, stringifyUrlEncoded } from '../../services/requestBuilder'
import type { RequestBody, RequestBodyType } from '../../types/api.types'

interface BodyTabProps {
  body: RequestBody
  onChange: (body: RequestBody) => void
  onFillWithAI?: () => Promise<void>
  fillingAI?: boolean
}

const BODY_TYPES: { value: RequestBodyType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'json', label: 'JSON' },
  { value: 'text', label: 'Text' },
  { value: 'xml', label: 'XML' },
  { value: 'binary', label: 'Binary' },
  { value: 'form-data', label: 'Form Data' },
  { value: 'x-www-form-urlencoded', label: 'URL Encoded' }
]

const EMPTY_JSON = '{\n  \n}'
const RAW_TYPES: RequestBodyType[] = ['json', 'text', 'xml']

/**
 * Switch the active body tab without losing anything: the outgoing tab's text is stashed in
 * `drafts`, form-data rows are always kept, and the incoming tab gets its own draft back.
 * A raw tab with no draft of its own inherits the current raw text (handy for JSON → XML copy-edits).
 */
function switchBodyType(body: RequestBody, next: RequestBodyType): RequestBody {
  if (next === body.type) return body
  const drafts = { ...body.drafts }
  if (body.type !== 'none' && body.type !== 'form-data' && body.type !== 'binary') drafts[body.type] = body.content

  let content = drafts[next]
  if (content === undefined) {
    content = RAW_TYPES.includes(next) && RAW_TYPES.includes(body.type) ? body.content : ''
  }
  if (next === 'json' && !content.trim()) content = EMPTY_JSON

  const out: RequestBody = { ...body, type: next, content: next === 'none' || next === 'form-data' || next === 'binary' ? '' : content, drafts }
  if (next === 'form-data' && !out.formData?.length) {
    out.formData = [{ id: uuidv4(), key: '', value: '', enabled: true, type: 'text' }]
  }
  return out
}

export function BodyTab({ body, onChange, onFillWithAI, fillingAI }: BodyTabProps) {
  const [bulk, setBulk] = useState(false)
  return (
    <div className="flex h-full min-h-0 flex-col p-2">
      <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1.5">
        {BODY_TYPES.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(switchBodyType(body, opt.value))}
            className={cn(
              'rounded-md border px-2.5 py-1 text-xs transition-colors',
              body.type === opt.value
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-accent'
            )}
          >
            {opt.label}
          </button>
        ))}
        {onFillWithAI && body.type !== 'form-data' && body.type !== 'binary' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto h-7 gap-1 text-xs"
            disabled={fillingAI}
            onClick={() => void onFillWithAI()}
          >
            {fillingAI ? <Spinner size="sm" className="text-current" /> : <Sparkles className="h-3.5 w-3.5" />}
            Fill with AI
          </Button>
        )}
      </div>

      {body.type === 'none' && (
        <p className="text-xs text-muted-foreground">This request does not have a body.</p>
      )}

      {(body.type === 'json' || body.type === 'text' || body.type === 'xml') && (
        <RequestCodeEditor
          value={body.content}
          onChange={(content) => onChange({ ...body, content })}
          languageFile={body.type === 'json' ? 'body.json' : body.type === 'xml' ? 'body.xml' : 'body.txt'}
          placeholder={body.type === 'json' ? '{ "key": "value" }' : body.type === 'xml' ? '<root>\n  <item>value</item>\n</root>' : 'Raw request body'}
          showFormat={body.type === 'json' || body.type === 'xml'}
          formatText={body.type === 'xml' ? formatXml : undefined}
          formatTitle={body.type === 'xml' ? 'Beautify XML' : undefined}
          className="min-h-0 flex-1"
        />
      )}

      {body.type === 'binary' && <BinaryPicker body={body} onChange={onChange} />}

      {body.type === 'x-www-form-urlencoded' && (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <div className="flex shrink-0 justify-end">
            <button
              type="button"
              onClick={() => setBulk((v) => !v)}
              className="rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {bulk ? 'Key-value edit' : 'Bulk edit'}
            </button>
          </div>
          {bulk ? (
            <RequestCodeEditor
              value={body.content}
              onChange={(content) => onChange({ ...body, content })}
              languageFile={null}
              placeholder={'one key=value per line\ngrant_type=client_credentials'}
              showCopy={false}
              className="min-h-0 flex-1"
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <KeyValueTable
                pairs={parseUrlEncoded(body.content)}
                onChange={(pairs) => onChange({ ...body, content: stringifyUrlEncoded(pairs) })}
              />
            </div>
          )}
        </div>
      )}

      {body.type === 'form-data' && (
        <div className="min-h-0 flex-1 overflow-auto">
          <FormDataTable
            fields={body.formData ?? []}
            onChange={(formData) => onChange({ ...body, formData })}
          />
        </div>
      )}
    </div>
  )
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function BinaryPicker({ body, onChange }: { body: RequestBody; onChange: (body: RequestBody) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const file = body.binary
  async function pick(picked: File | undefined) {
    if (!picked) return
    const fileBase64 = await readBase64(picked)
    onChange({
      ...body,
      binary: {
        id: file?.id ?? uuidv4(),
        key: '',
        value: picked.name,
        enabled: true,
        type: 'file',
        fileName: picked.name,
        fileContentType: picked.type || 'application/octet-stream',
        fileBase64
      }
    })
  }
  return (
    <div className="flex items-center gap-2 text-xs">
      <input ref={input} type="file" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => input.current?.click()}>
        <Paperclip className="h-3.5 w-3.5" />
        {file?.fileName ? 'Change file' : 'Choose file'}
      </Button>
      {file?.fileName ? (
        <>
          <span className="truncate text-foreground">{file.fileName}</span>
          {!file.fileBase64 && <span className="text-amber-600">file not attached — choose it again</span>}
          <button type="button" aria-label="Remove file" className="rounded p-1 text-muted-foreground hover:bg-accent" onClick={() => onChange({ ...body, binary: undefined })}>
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      ) : (
        <span className="text-muted-foreground">The chosen file is sent as the raw request body.</span>
      )}
    </div>
  )
}
