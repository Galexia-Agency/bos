// Reads the data tables of a BOS database (old or new schema) into a Dataset, and compares a database against one.
import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Dataset, Row, Table } from '../migration/source'

/** The tables that hold data a copy must carry over. Boards, ledgers and images are rebuilt by the backfill. */
export const cloned = ['clients', 'contacts', 'projects', 'domains', 'products', 'pandleDashboard'] as const satisfies readonly Table[]

export function readDataset(db: DatabaseSync): Dataset {
  const records = { lists: [], cards: [] } as unknown as Dataset['records']
  for (const name of cloned) records[name] = db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all() as Row[]
  const sequences: Record<string, number> = {}
  for (const row of db.prepare('SELECT name, seq FROM sqlite_sequence').all() as { name: string, seq: number }[]) sequences[row.name] = row.seq

  return { records, sequences }
}

const fingerprint = (rows: Row[]) => createHash('sha256').update(rows.map(row => JSON.stringify(row, Object.keys(row).sort())).sort().join('\n')).digest('hex')

/**
 * Every row the source had must be in `db`, identical in every column the source had. Columns that only exist in the
 * newer schema (such as `version`) are not compared. Returns what was checked, or throws on the first difference.
 */
export function compareDataset(source: Dataset, db: DatabaseSync) {
  const checked: Record<string, number> = {}
  for (const name of cloned) {
    const expected = source.records[name]
    const columns = expected[0] ? Object.keys(expected[0]) : []
    const actual = (db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all() as Row[]).map(row => Object.fromEntries(columns.map(column => [column, row[column]]))) as Row[]
    if (actual.length !== expected.length) throw new Error(`Row count mismatch in ${name}: ${actual.length} copied, ${expected.length} in the source`)
    if (fingerprint(actual) !== fingerprint(expected)) throw new Error(`Content mismatch in ${name}`)
    checked[name] = actual.length
  }
  for (const [name, seq] of Object.entries(source.sequences)) {
    if (!(name in checked)) continue
    const row = db.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get(name) as { seq: number } | undefined
    if (row?.seq !== seq) throw new Error(`Sequence mismatch in ${name}`)
  }

  return checked
}
