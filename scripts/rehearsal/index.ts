// Rehearses the whole migration against a fresh LOCAL D1 filled with production-shaped data, and checks every step.
//   pnpm rehearse
// Nothing here touches Cloudflare: it uses the local D1 that `wrangler dev` uses, and resets it first.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { backfillStatements, convertBoards, type SourceClient, type SourceProject } from '../migration/boards'
import { convert } from '../migration/convert'
import { d1 } from '../migration/d1'
import { expected, syntheticDataset } from './synthetic'

const node = process.execPath
const wrangler = ['node_modules/wrangler/wrangler-dist/cli.js']
const local = d1('local')
const timings: [string, number][] = []

function time<T>(label: string, work: () => T) {
  const start = performance.now()
  const result = work()
  timings.push([label, Math.round(performance.now() - start)])

  return result
}

function cli(script: string, ...args: string[]) {
  const start = performance.now()
  const result = spawnSync(node, ['node_modules/tsx/dist/cli.mjs', script, ...args], { encoding: 'utf8', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } })
  timings.push([`${script.split('/').at(-1)!.replace('.ts', '')} ${args.join(' ')}`, Math.round(performance.now() - start)])

  return { code: result.status, out: `${result.stdout}${result.stderr}` }
}

const count = (db: ReturnType<typeof local.exportCopy>, sql: string) => (db.prepare(sql).get() as { n: number }).n

// ---- 0. a clean local database ----------------------------------------------------------------------------
rmSync('.wrangler/state', { recursive: true, force: true })
execFileSync(node, [...wrangler, 'd1', 'migrations', 'apply', 'DB', '--config', 'wrangler.jsonc', '--local'], { stdio: 'ignore' })

// ---- 1. production-shaped data ----------------------------------------------------------------------------
const dataset = time('generate dataset', () => syntheticDataset())
const convertStart = performance.now()
const sql = await convert(dataset)
timings.push(['convert to SQL', Math.round(performance.now() - convertStart)])
mkdirSync('.private', { recursive: true })
const seedFile = '.private/rehearsal-seed.sql'
writeFileSync(seedFile, sql)
time('seed local D1', () => execFileSync(node, [...wrangler, 'd1', 'execute', 'DB', '--config', 'wrangler.jsonc', '--local', '--file', seedFile, '--yes'], { stdio: 'ignore', maxBuffer: 512 * 1024 * 1024 }))
unlinkSync(seedFile)
const seeded = local.exportCopy()
assert.equal(count(seeded, 'SELECT count(*) AS n FROM projects'), expected.projects)
assert.equal(count(seeded, 'SELECT count(*) AS n FROM lists'), 1, 'one stray list row, as in production')
const largest = count(seeded, 'SELECT max(length(lists)) AS n FROM projects')
console.info(`Seeded: ${expected.clients} clients, ${expected.projects} projects, largest board ${(largest / 1024).toFixed(0)} KB`)
assert.ok(largest > 200 * 1024 && largest < 235 * 1024, `largest board should be near 218 KB, was ${largest}`)

// ---- 2. what the backfill will ask D1 to run ---------------------------------------------------------------
const projects = seeded.prepare('SELECT id, lists, pandle_income_transactions, pandle_expenses_transactions, pandle_income, pandle_expenses, created_at, updated_at FROM projects ORDER BY id').all() as unknown as SourceProject[]
const clients = seeded.prepare('SELECT * FROM clients ORDER BY id').all() as unknown as SourceClient[]
const plan = time('plan backfill (in memory)', () => convertBoards({ projects, clients }))
const statements = backfillStatements(plan)
const bytes = statements.map(statement => Buffer.byteLength(statement))
const report = plan.report
console.info('Plan:', { statements: statements.length, totalMB: (bytes.reduce((a, b) => a + b, 0) / 1048576).toFixed(2), largestStatementKB: (Math.max(...bytes) / 1024).toFixed(1) }, report)
assert.equal(report.projectsWithBoards, expected.projectsWithBoards)
assert.equal(report.lists, expected.lists)
assert.equal(report.cards, expected.cards)
assert.equal(report.renamedCardIds, expected.renamedCardIds)
assert.equal(report.droppedAssignees, expected.droppedAssignees)
assert.equal(report.cloudinaryCards, expected.cloudinaryCards)
assert.equal(report.clientsWithAddress, expected.clientsWithAddress)
assert.equal(report.addressesDifferFromColumns, expected.addressesDiffer)
assert.equal(report.totalsDifferFromStored, 0)
assert.ok(Math.max(...bytes) < 99000, 'every statement must fit D1\'s 100 KB limit')
const expectedTransactions = projects.reduce((sum, project) => sum + [project.pandle_income_transactions, project.pandle_expenses_transactions].reduce((inner, json) => inner + (json ? (JSON.parse(json) as unknown[]).length : 0), 0), 0)
assert.equal(report.transactions, expectedTransactions)

// ---- 3. the real CLIs, in the order the cutover will use them ----------------------------------------------
const board = 'scripts/migration/boards-cli.ts'
let step = cli(board, 'backfill', 'local')
assert.equal(step.code, 1, 'a backfill must refuse to run over the stray list row')
assert.match(step.out, /--remove-empty-lists/)
step = cli(board, 'backfill', 'local', '--remove-empty-lists')
assert.equal(step.code, 0, step.out)
assert.match(step.out, /Dry run: nothing written/)
assert.equal(count(local.exportCopy(), 'SELECT count(*) AS n FROM cards'), 0, 'the dry run wrote nothing')
step = cli(board, 'backfill', 'local', '--remove-empty-lists', '--apply')
assert.equal(step.code, 0, step.out)
assert.match(step.out, /Applied and verified/)

const after = local.exportCopy()
assert.equal(count(after, 'SELECT count(*) AS n FROM lists'), expected.lists)
assert.equal(count(after, 'SELECT count(*) AS n FROM cards'), expected.cards)
assert.equal(count(after, 'SELECT count(DISTINCT id) AS n FROM cards'), expected.cards, 'duplicate card ids were given new ids')
assert.equal(count(after, 'SELECT count(*) AS n FROM pandle_transactions'), expectedTransactions)
assert.equal(count(after, 'SELECT count(*) AS n FROM cards WHERE description LIKE \'%res.cloudinary.com%\''), expected.cloudinaryCards)
assert.equal(count(after, 'SELECT count(*) AS n FROM clients WHERE address_line_1 IS NOT NULL AND address IS NOT NULL AND address <> \'\' AND json_extract(address, \'$.line1\') = address_line_1'), expected.clientsWithAddress, 'address columns now match the address JSON')
step = cli(board, 'verify', 'local')
assert.equal(step.code, 0, step.out)
step = cli(board, 'backfill', 'local', '--apply')
assert.equal(step.code, 1, 'a second backfill must refuse')

step = cli('scripts/migration/images-cli.ts', 'copy', 'local')
assert.equal(step.code, 0, step.out)
assert.match(step.out, new RegExp(`pictures: ${expected.cloudinaryCards}`))

// ---- 4. the way back: new edits have been made since the cutover, then we roll back ------------------------
const touched = (db: ReturnType<typeof local.exportCopy>) => new Set([
  (db.prepare('SELECT l.project_id AS id FROM cards c JOIN lists l ON l.id = c.list_id ORDER BY c.id LIMIT 1').get() as { id: number }).id,
  (db.prepare('SELECT id FROM projects WHERE lists IS NULL ORDER BY id LIMIT 1').get() as { id: number }).id,
  1, 2
])
const edited = touched(local.exportCopy())
local.execute([
  'UPDATE cards SET title = title || \' (edited)\', version = version + 1 WHERE id = (SELECT c.id FROM cards c ORDER BY c.id LIMIT 1);',
  'INSERT INTO lists (id, project_id, title, archived, position, version, created_at, updated_at) SELECT \'fresh-list\', id, \'Fresh list\', 0, \'a0\', 1, \'2027-01-01 00:00:00.000\', \'2027-01-01 00:00:00.000\' FROM projects WHERE lists IS NULL ORDER BY id LIMIT 1;',
  'INSERT INTO cards (id, list_id, title, description, due_date, archived, position, version, created_at, updated_at) VALUES (\'fresh-card\', \'fresh-list\', \'Written after cutover\', \'<p>Hello 🚲</p>\', \'2027-02-03\', 0, \'a0\', 1, \'2027-01-01 00:00:00.000\', \'2027-01-01 00:00:00.000\');',
  'INSERT INTO cards (id, list_id, title, description, due_date, archived, position, version, created_at, updated_at) SELECT \'big-new-card\', id, \'Added to the big board\', NULL, NULL, 0, \'zz\', 1, \'2027-01-01 00:00:00.000\', \'2027-01-01 00:00:00.000\' FROM lists WHERE project_id = 1 ORDER BY position LIMIT 1;',
  'DELETE FROM cards WHERE id = (SELECT c.id FROM cards c JOIN lists l ON l.id = c.list_id WHERE l.project_id = 2 ORDER BY c.id LIMIT 1);'
])
step = cli(board, 'verify', 'local')
assert.notEqual(step.code, 0, 'verify must notice that the tables have moved on')
step = cli(board, 'rollback', 'local')
assert.equal(step.code, 0, step.out)
assert.match(step.out, new RegExp(`Rollback rehearsal verified: ${edited.size} of 193 projects changed`))
step = cli(board, 'rollback', 'local', '--apply')
assert.equal(step.code, 0, step.out)
const rolledBack = local.exportCopy()
assert.equal(count(rolledBack, 'SELECT count(*) AS n FROM projects WHERE version = 1'), expected.projects - edited.size, 'only the boards that changed were rewritten')
assert.equal(count(rolledBack, 'SELECT count(*) AS n FROM projects WHERE lists LIKE \'%Fresh list%\' AND lists LIKE \'%Written after cutover%\''), 1, 'a list added after cutover is in the old JSON')
assert.equal(count(rolledBack, 'SELECT count(*) AS n FROM projects WHERE id = 1 AND lists LIKE \'%Added to the big board%\''), 1)
assert.ok(count(rolledBack, 'SELECT max(length(lists)) AS n FROM projects') > 150 * 1024, 'the large board was rebuilt in chunks')
step = cli(board, 'verify', 'local')
assert.equal(step.code, 0, step.out)

console.info('\nStep timings (ms):')
for (const [label, ms] of timings) console.info(`  ${String(ms).padStart(7)}  ${label}`)
console.info('\nRehearsal passed.')
