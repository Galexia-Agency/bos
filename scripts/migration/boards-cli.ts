// Backfill, verify or roll back boards on a D1 database.
//   tsx scripts/migration/boards-cli.ts backfill|verify|rollback|reset local|staging|production [--apply] [--remove-empty-lists]
// Without --apply nothing is written: the work is rehearsed on an exported copy and the report printed.
import type { DatabaseSync } from 'node:sqlite'
import { d1, targets, type Target } from './d1'
import { backfillStatements, boardContent, boardsToJson, convertBoards, rollbackStatements, verifyBoards, type SourceClient, type SourceProject } from './boards'

const [operation, target, ...flags] = process.argv.slice(2)
const apply = flags.includes('--apply')
const removeEmptyLists = flags.includes('--remove-empty-lists')
if (!['backfill', 'verify', 'rollback', 'reset'].includes(operation ?? '') || !targets.includes(target ?? '')) {
  throw new Error('Usage: backfill|verify|rollback|reset local|staging|production [--apply] [--remove-empty-lists]')
}

const { exportCopy, execute } = d1(target as Target)

const count = (db: DatabaseSync, table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n
const load = (db: DatabaseSync) => ({
  projects: db.prepare('SELECT id, lists, pandle_income_transactions, pandle_expenses_transactions, pandle_income, pandle_expenses, created_at, updated_at FROM projects ORDER BY id').all() as unknown as SourceProject[],
  clients: db.prepare('SELECT * FROM clients ORDER BY id').all() as unknown as SourceClient[]
})

function requireFreeze() {
  if (apply && target === 'production' && process.env.BOS_FROZEN !== 'yes') {
    throw new Error('Production write freeze required: set WRITE_ENABLED=false first, take a D1 Time Travel bookmark, then set BOS_FROZEN=yes')
  }
}

function run() {
  requireFreeze()
  const db = exportCopy()
  if (operation === 'verify') {
    console.info('Verified', verifyBoards(db))

    return
  }
  if (operation === 'reset') {
    if (target === 'production') throw new Error('Reset is not available on production. Restore a Time Travel bookmark instead.')
    if (apply) execute(['DELETE FROM cards;', 'DELETE FROM lists;', 'DELETE FROM pandle_transactions;'])
    console.info(apply ? 'Board tables emptied' : 'Dry run: would empty cards, lists and pandle_transactions')

    return
  }
  if (operation === 'backfill') {
    const existing = { lists: count(db, 'lists'), cards: count(db, 'cards'), transactions: count(db, 'pandle_transactions') }
    const empty = db.prepare('SELECT count(*) AS n FROM lists WHERE id NOT IN (SELECT list_id FROM cards)').get() as { n: number }
    if (existing.cards || existing.transactions || (existing.lists && !(removeEmptyLists && existing.lists === empty.n))) {
      throw new Error(`Refusing to overwrite existing data: ${JSON.stringify(existing)}. ${existing.lists === empty.n && !existing.cards ? 'The lists have no cards; pass --remove-empty-lists to remove them.' : ''}`)
    }
    const statements = removeEmptyLists && existing.lists ? ['DELETE FROM lists;'] : []
    if (statements.length) db.exec(statements[0]!)
    const backfill = convertBoards(load(db))
    const sql = backfillStatements(backfill)
    for (const statement of sql) db.exec(statement)
    const verified = verifyBoards(db)
    console.info('Report', backfill.report)
    console.info('Rehearsal verified', verified)
    if (!apply) return console.info('Dry run: nothing written. Add --apply to write.')
    execute([...statements, ...sql])
    console.info('Applied and verified', verifyBoards(exportCopy()))

    return
  }
  // rollback: tables -> projects.lists. It is needed after new edits, so the tables are expected to differ from the old JSON.
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign key violation')
  const { projects, clients } = load(db)
  const names = new Map(clients.map(client => [client.id, client]))
  const owners = db.prepare('SELECT id, client_id FROM projects').all() as { id: number, client_id: number }[]
  const rebuilt = boardsToJson(
    db.prepare('SELECT * FROM lists').all() as never[], db.prepare('SELECT * FROM cards').all() as never[],
    owners.map(project => ({ id: project.id, client: names.get(project.client_id)! }))
  )
  // Only boards that actually changed are rewritten. Untouched projects keep their version and timestamp.
  const changed = new Map([...rebuilt].filter(([id]) => JSON.stringify(boardContent(rebuilt.get(id)!)) !== JSON.stringify(boardContent(projects.find(project => project.id === id)!.lists))))
  const sql = rollbackStatements(changed)
  for (const statement of sql) db.exec(statement)
  // Proof: with the rebuilt JSON in place, the old JSON and the tables must agree exactly, for every project.
  verifyBoards(db)
  console.info(`Rollback rehearsal verified: ${changed.size} of ${owners.length} projects changed, and the rebuilt JSON matches the tables`)
  if (!apply) return console.info('Dry run: nothing written. Add --apply to write.')
  execute(sql)
  console.info('Rollback applied')
}

try {
  run()
} catch (error) {
  console.error('Stopped:', error instanceof Error ? error.message.split('\n')[0]?.slice(0, 300) : 'unknown failure')
  process.exitCode = 1
}
