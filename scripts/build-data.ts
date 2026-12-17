import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Dataset } from '../src/lib/data/types'

const STEP_MS = 10_000
const FIRST_MIDNIGHT = Date.parse('2026-02-01T00:00:00-05:00')

// "Sun Feb 01 2026 06:11:20 GMT-0500 (hora estándar de Colombia)"
const TS_RE = /^\w{3} (\w{3}) (\d{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT([+-])(\d{2})(\d{2})/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseTimestamp(header: string): number {
  const m = TS_RE.exec(header)
  if (!m) throw new Error(`Unrecognised timestamp header: ${header}`)
  const [, mon, d, y, hh, mm, ss, sign, oh, om] = m
  const month = MONTHS.indexOf(mon)
  if (month < 0) throw new Error(`Unknown month in header: ${header}`)
  const offsetMs = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om)) * 60_000
  // The header shows local time at `offsetMs` from UTC, so UTC = local - offset.
  return Date.UTC(Number(y), month, Number(d), Number(hh), Number(mm), Number(ss)) - offsetMs
}

/** One CSV = one header row + one data row; columns 0-3 are metadata. */
export function parseCsv(text: string): Map<number, number> {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lines.length !== 2) throw new Error(`Expected 2 rows, found ${lines.length}`)
  const header = lines[0].split(',')
  const row = lines[1].split(',')
  if (header.length !== row.length) throw new Error('Header and data row differ in length')
  const out = new Map<number, number>()
  for (let i = 4; i < header.length; i++) {
    if (row[i].trim() === '') continue
    out.set(parseTimestamp(header[i]), Number(row[i]))
  }
  return out
}

export function buildDataset(maps: Map<number, number>[]): Dataset {
  const merged = new Map<number, number>()
  for (const map of maps) {
    for (const [ts, v] of map) {
      const prev = merged.get(ts)
      if (prev !== undefined && prev !== v) {
        throw new Error(`Conflicting values at ${new Date(ts).toISOString()}: ${prev} vs ${v}`)
      }
      merged.set(ts, v)
    }
  }
  let last = FIRST_MIDNIGHT
  for (const ts of merged.keys()) {
    if ((ts - FIRST_MIDNIGHT) % STEP_MS !== 0) throw new Error(`Timestamp off the 10 s grid: ${ts}`)
    if (ts < FIRST_MIDNIGHT) throw new Error(`Timestamp before ${FIRST_MIDNIGHT}: ${ts}`)
    if (ts > last) last = ts
  }
  const values: (number | null)[] = new Array((last - FIRST_MIDNIGHT) / STEP_MS + 1).fill(null)
  for (const [ts, v] of merged) values[(ts - FIRST_MIDNIGHT) / STEP_MS] = v
  return { start: FIRST_MIDNIGHT, stepMs: STEP_MS, values }
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const dir = path.join(root, 'context/store_availability_data/Archivo')
  const files = readdirSync(dir).filter((f) => f.endsWith('.csv'))
  const ds = buildDataset(files.map((f) => parseCsv(readFileSync(path.join(dir, f), 'utf8'))))
  const outDir = path.join(root, 'src/data')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(path.join(outDir, 'availability.json'), JSON.stringify(ds))
  const nonNull = ds.values.filter((v) => v !== null).length
  console.log(`${files.length} files -> ${nonNull} readings across ${ds.values.length} slots`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
