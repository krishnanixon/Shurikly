/** Data files for data-driven runs: each row is one iteration and its columns become variables. */

export type DataRow = Record<string, string>

/** RFC 4180 CSV: quoted fields, `""` escapes, CRLF or LF line ends, optional BOM. First row is the header. */
export function parseCsv(text: string): DataRow[] {
  const source = text.replace(/^\uFEFF/, '')
  const records: string[][] = []
  let field = ''
  let record: string[] = []
  let quoted = false
  let i = 0
  let fieldStarted = false

  const endField = () => {
    record.push(field)
    field = ''
    fieldStarted = false
  }
  const endRecord = () => {
    endField()
    // Skip blank lines.
    if (record.length > 1 || record[0] !== '') records.push(record)
    record = []
  }

  while (i < source.length) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        quoted = false
        i++
        continue
      }
      field += ch
      i++
      continue
    }
    if (ch === '"' && !fieldStarted) {
      quoted = true
      fieldStarted = true
      i++
    } else if (ch === ',') {
      endField()
      i++
    } else if (ch === '\r' || ch === '\n') {
      endRecord()
      i += ch === '\r' && source[i + 1] === '\n' ? 2 : 1
    } else {
      field += ch
      fieldStarted = true
      i++
    }
  }
  if (quoted) throw new Error('Unterminated quoted field')
  if (field !== '' || record.length > 0) endRecord()

  if (records.length === 0) return []
  const header = records[0].map((name) => name.trim())
  header.forEach((name, index) => {
    if (!name) throw new Error(`Column ${index + 1} of the header row has no name`)
  })
  return records.slice(1).map((values, rowIndex) => {
    if (values.length > header.length) {
      throw new Error(
        `Row ${rowIndex + 2} has ${values.length} fields but the header has ${header.length}`
      )
    }
    const row: DataRow = {}
    header.forEach((name, index) => {
      row[name] = values[index] ?? ''
    })
    return row
  })
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

/** A JSON array of objects. Non-string values are stringified (objects and arrays as JSON). */
export function parseJsonRows(text: string): DataRow[] {
  const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
  if (!Array.isArray(parsed)) throw new Error('Expected a JSON array of objects')
  return parsed.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Item ${index + 1} is not an object`)
    }
    const row: DataRow = {}
    for (const [key, value] of Object.entries(item)) row[key] = stringify(value)
    return row
  })
}

export function parseDataFile(fileName: string, text: string): DataRow[] {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.json')) return parseJsonRows(text)
  if (lower.endsWith('.csv')) return parseCsv(text)
  return text.trimStart().startsWith('[') ? parseJsonRows(text) : parseCsv(text)
}

/**
 * Data row for each iteration. Without `--iterations` there is one iteration per row; with more
 * iterations than rows the last row repeats (as in Newman).
 */
export function planIterations(
  rows: DataRow[] | null,
  iterations: number | undefined
): Array<DataRow | undefined> {
  const count = iterations ?? (rows && rows.length > 0 ? rows.length : 1)
  return Array.from({ length: count }, (_, index) =>
    rows && rows.length > 0 ? rows[Math.min(index, rows.length - 1)] : undefined
  )
}
