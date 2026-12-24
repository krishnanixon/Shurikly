import { useMemo } from 'react'
import { parseDelimited } from '@shared/lib/format-response'

const MAX_ROWS = 1000

export function CsvTable({ body, delimiter, search }: { body: string; delimiter: ',' | '\t'; search: string }) {
  const { rows, truncated } = useMemo(() => parseDelimited(body, delimiter, MAX_ROWS + 1), [body, delimiter])
  const [header, ...data] = rows
  const needle = search.trim().toLowerCase()
  const visible = needle ? data.filter((row) => row.some((cell) => cell.toLowerCase().includes(needle))) : data

  if (!header) return <p className="text-xs text-muted-foreground">Empty body</p>

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {truncated && (
        <p className="shrink-0 text-[11px] text-muted-foreground">
          Showing the first {MAX_ROWS.toLocaleString()} rows — use Raw or save the file for the rest.
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border/60">
        <table className="w-full border-collapse font-mono text-[11px]">
          <thead className="sticky top-0 bg-muted">
            <tr>
              {header.map((cell, i) => (
                <th key={i} className="whitespace-nowrap border-b border-r border-border/60 px-2 py-1 text-left font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, r) => (
              <tr key={r} className="hover:bg-accent/40">
                {row.map((cell, c) => (
                  <td key={c} className="max-w-xs truncate border-b border-r border-border/40 px-2 py-1" title={cell}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
