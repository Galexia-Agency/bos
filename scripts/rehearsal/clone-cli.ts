// Copies production's data into STAGING so a rehearsal runs on the real thing.
//   tsx scripts/rehearsal/clone-cli.ts staging [--apply] [--reset]
// Production is only ever read. The target can only be staging (or local). Without --apply nothing is written.
// --reset first empties staging's data tables. Without it the copy refuses to run over data.
import { convert } from '../migration/convert'
import { d1, type Target } from '../migration/d1'
import { cloned, compareDataset, readDataset } from './dataset'

const [target, ...flags] = process.argv.slice(2)
const apply = flags.includes('--apply')
const reset = flags.includes('--reset')
if (target !== 'staging' && target !== 'local') throw new Error('Usage: staging|local [--apply] [--reset]. Production is never a target.')

// Order matters for foreign keys: children before parents.
const clearOrder = ['cards', 'lists', 'pandle_transactions', 'images', 'domains', 'contacts', 'projects', 'products', 'clients', 'pandleDashboard']

async function run() {
  const source = readDataset(d1('production' as Target).exportCopy())
  const counts = Object.fromEntries(cloned.map(name => [name, source.records[name].length]))
  console.info('Production (read only):', counts)
  const destination = d1(target as Target)
  const existing = destination.exportCopy()
  const occupied = clearOrder.filter(name => (existing.prepare(`SELECT count(*) AS n FROM "${name}"`).get() as { n: number }).n > 0)
  if (occupied.length && !reset) throw new Error(`${target} already holds data (${occupied.join(', ')}). Pass --reset to empty it first.`)
  if (!apply) return console.info(`Dry run: nothing written. ${occupied.length ? `--reset would empty: ${occupied.join(', ')}.` : `${target} is empty.`} Add --apply to copy.`)
  const statements = [...(reset ? clearOrder.map(name => `DELETE FROM "${name}";`) : []), await convert(source)]
  // Sequences are rebuilt by the copy, so clear them with the data.
  if (reset) statements.splice(clearOrder.length, 0, `DELETE FROM sqlite_sequence WHERE name IN (${cloned.filter(name => name !== 'pandleDashboard').map(name => `'${name}'`).join(',')});`)
  destination.execute(statements)
  console.info('Copied and verified:', compareDataset(source, destination.exportCopy()))
}

run().catch(error => {
  console.error('Stopped:', error instanceof Error ? error.message.split('\n')[0]?.slice(0, 300) : 'unknown failure')
  process.exitCode = 1
})
