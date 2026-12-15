import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { convert } from '../scripts/migration/convert'
import { cloned, compareDataset, readDataset } from '../scripts/rehearsal/dataset'
import { syntheticDataset } from '../scripts/rehearsal/synthetic'

const migrations = readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()
const fresh = (upTo = migrations.length) => {
  const db = new DatabaseSync(':memory:')
  for (const file of migrations.slice(0, upTo)) db.exec(readFileSync(`drizzle/${file}`, 'utf8'))

  return db
}

describe('cloning production into staging', () => {
  it('copies a production-sized database exactly, including a board that needs chunked writes', async () => {
    // Production still has the old schema (migrations 0000 to 0002). Staging has the new one.
    const source = fresh(3)
    const dataset = syntheticDataset()
    const old = { ...dataset, records: { ...dataset.records, lists: [], cards: [] } }
    // Strip columns the old schema does not have.
    for (const name of cloned) old.records[name] = old.records[name].map(({ version: _version, ...row }) => row)
    source.exec(await convert(old))
    const read = readDataset(source)
    expect(read.records.projects).toHaveLength(193)
    expect(Math.max(...read.records.projects.map(row => String(row.lists ?? '').length))).toBeGreaterThan(200 * 1024)

    const staging = fresh()
    staging.exec(await convert(read))
    const checked = compareDataset(read, staging)
    expect(checked).toMatchObject({ clients: 122, contacts: 107, projects: 193, products: 13, pandleDashboard: 70 })
    // The newer column took its default.
    expect(staging.prepare('SELECT min(version) AS low, max(version) AS high FROM projects').get()).toEqual({ low: 1, high: 1 })
  })

  it('notices a changed value and a missing row', async () => {
    const source = fresh()
    source.exec(await convert(syntheticDataset()))
    const read = readDataset(source)
    const copy = fresh()
    copy.exec(await convert(read))
    expect(() => compareDataset(read, copy)).not.toThrow()
    copy.exec('UPDATE clients SET business_name = \'Changed\' WHERE id = 1')
    expect(() => compareDataset(read, copy)).toThrow(/Content mismatch in clients/)
    copy.exec('DELETE FROM contacts WHERE id = 1')
    expect(() => compareDataset(read, copy)).toThrow(/Row count mismatch|Content mismatch/)
  })
})
