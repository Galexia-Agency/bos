// Backfill, verify or roll back boards on a D1 database.
//   tsx scripts/migration/boards-cli.ts backfill|verify|rollback|reset local|staging|production [--apply] [--remove-empty-lists]
// Without --apply nothing is written: the work is rehearsed on an exported copy and the report printed.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { backfillStatements, boardContent, boardsToJson, convertBoards, rollbackStatements, verifyBoards, type SourceClient, type SourceProject } from './boards'

const [operation, target, ...flags] = process.argv.slice(2)
const apply = flags.includes('--apply')
const removeEmptyLists = flags.includes('--remove-empty-lists')
if (!['backfill', 'verify', 'rollback', 'reset'].includes(operation ?? '') || !['local', 'staging', 'production'].includes(target ?? '')) {
  throw new Error('Usage: backfill|verify|rollback|reset local|staging|production [--apply] [--remove-empty-lists]')
}

function wrangler(...args: string[]) {
  const config = target === 'local' ? ['--config', 'wrangler.jsonc', '--local'] : ['--config', `wrangler.${target}.jsonc`, '--remote']
  try {
    return execFileSync(process.execPath, ['node_modules/wrangler/wrangler-dist/cli.js', 'd1', args[0]!, 'DB', ...config, ...args.slice(1)], {
      maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }
    }).toString()
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? ''
    const reason = stderr.match(/(?:no such table|UNIQUE constraint failed|FOREIGN KEY constraint failed|not authorized|SQLITE_[A-Z_]+|statement too long|unauthorized)/i)
    throw new Error(`Wrangler ${args[0]} failed: ${reason?.[0] ?? 'check the private Wrangler log'}`, { cause: error })
  }
}

function exportCopy() {
  mkdirSync('.private', { recursive: true })
  const file = `.private/${crypto.randomUUID()}.sql`
  wrangler('export', '--output', file)
  try {
    const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
    db.exec(readFileSync(file, 'utf8'))

    return db
  } finally {
    unlinkSync(file)
  }
}

function execute(statements: string[]) {
  mkdirSync('.private', { recursive: true })
  const file = `.private/${crypto.randomUUID()}.sql`
  writeFileSync(file, statements.join('\n'), { flag: 'wx' })
  try {
    wrangler('execute', '--file', file, '--yes')
  } finally {
    unlinkSync(file)
  }
}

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
  // rollback: tables -> projects.lists
  verifyBoards(db)
  const { projects, clients } = load(db)
  const names = new Map(clients.map(client => [client.id, client]))
  const owners = db.prepare('SELECT id, client_id FROM projects').all() as { id: number, client_id: number }[]
  const boards = boardsToJson(
    db.prepare('SELECT * FROM lists').all() as never[], db.prepare('SELECT * FROM cards').all() as never[],
    owners.map(project => ({ id: project.id, client: names.get(project.client_id)! }))
  )
  for (const project of projects) {
    if (JSON.stringify(boardContent(boards.get(project.id)!)) !== JSON.stringify(boardContent(project.lists))) {
      console.info(`Project ${project.id}: board differs from the saved JSON and will be rewritten`)
    }
  }
  const sql = rollbackStatements(boards)
  for (const statement of sql) db.exec(statement)
  for (const project of owners) {
    const row = db.prepare('SELECT lists FROM projects WHERE id = ?').get(project.id) as { lists: string }
    if (row.lists !== boards.get(project.id)) throw new Error(`Rollback rehearsal mismatch in project ${project.id}`)
  }
  console.info('Rollback rehearsal verified for', owners.length, 'projects')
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
