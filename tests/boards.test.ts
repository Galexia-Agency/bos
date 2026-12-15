import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it, vi } from 'vitest'
import { cloudinaryUrls, copyAll, copyImage, rewriteDescription } from '../scripts/migration/images'
import { backfillStatements, boardContent, boardsToJson, convertBoards, rollbackStatements, verifyBoards, type SourceClient, type SourceProject } from '../scripts/migration/boards'

const migrations = readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()
const migrate = (db: DatabaseSync, upTo = migrations.length) => {
  for (const file of migrations.slice(0, upTo)) db.exec(readFileSync(`drizzle/${file}`, 'utf8'))
}

const card = (id: string | null, title: string, extra: Record<string, unknown> = {}) => ({
  id, title, description: '', date: null, createdDate: 1_700_000_000_000, updatedDate: 1_700_000_100_000,
  assignee: 'joe@galexia.agency', ...extra
})
const board = JSON.stringify([
  { id: 'l1', title: 'To do', items: [
    card('c1', 'First', { description: '<p>Hello</p>', date: '2026-05-04' }),
    card('c2', 'Second', { description: '<p></p>', assignee: 'someone@example.com' }),
    card('c3', 'Archived', { archived: true, description: '<img src="https://res.cloudinary.com/x/image/upload/BOS/a.png">' })
  ] },
  { id: 'l2', title: 'Done', archived: true, items: [card('c1', 'Duplicate of first'), card(null, 'No id')] },
  { id: 'l3', title: 'Empty', items: [] }
])
const payments = JSON.stringify([
  { id: '10', attributes: { 'total-amount': '100.50', type: 'Invoice', date: '2026-01-01' } },
  { id: '11', attributes: { 'total-amount': 0.5, type: 'BankPayment', date: '2026-01-02' } },
  { attributes: { 'total-amount': '1', type: 'Invoice' } }
])
const address = JSON.stringify({ line1: '1 High St', line2: '', town: 'Leeds', postcode: 'LS1 1AA', country: 'UK' })

function seed(db: DatabaseSync) {
  const client = db.prepare('INSERT INTO clients (id, business_name, business_shortname, address, address_line_1, address_town) VALUES (?, ?, ?, ?, ?, ?)')
  client.run(1, 'Acme', 'acme', address, '9 Old Rd', 'Leeds')
  client.run(2, 'No address', 'none', null, null, null)
  const project = db.prepare(`INSERT INTO projects (id, client_id, name, status, lists, pandle_income_transactions, pandle_income, pandle_expenses_transactions, pandle_expenses, created_at, updated_at)
    VALUES (?, 1, ?, 'On-Going', ?, ?, ?, ?, ?, '2021-01-01 00:00:00.000', '2022-02-02 00:00:00.000')`)
  project.run(1, 'Site', board, payments, '101', null, null)
  project.run(2, 'Blank string', '', null, null, null, null)
  project.run(3, 'Null', null, null, null, null, null)
  project.run(4, 'Empty array', '[]', null, null, null, null)
}

function load(db: DatabaseSync) {
  const projects = db.prepare('SELECT id, lists, pandle_income_transactions, pandle_expenses_transactions, pandle_income, pandle_expenses, created_at, updated_at FROM projects ORDER BY id').all() as unknown as SourceProject[]
  const clients = db.prepare('SELECT * FROM clients ORDER BY id').all() as unknown as SourceClient[]

  return { projects, clients }
}

describe('board backfill', () => {
  it('converts JSON boards to rows, verifies them, and reports what it changed', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db)
    seed(db)
    let n = 0
    const backfill = convertBoards({ ...load(db), now: new Date('2026-12-15T00:00:00Z'), newId: () => `new-${++n}` })
    expect(backfill.report).toMatchObject({
      projectsWithBoards: 1, lists: 3, cards: 5, renamedCardIds: 1, missingIds: 1, droppedAssignees: 1, cloudinaryCards: 1,
      base64Cards: 0, emptyDescriptions: 1, transactions: 3, transactionsWithoutId: 1, clientsWithAddress: 1, addressesDifferFromColumns: 1
    })
    for (const statement of backfillStatements(backfill)) db.exec(statement)
    expect(verifyBoards(db)).toEqual({ projects: 4, lists: 3, cards: 5, transactions: 3 })
    // Archived flags, order and the normalised empty description survive.
    const titles = db.prepare('SELECT title FROM cards').all().map(row => row.title as string).sort()
    expect(titles).toEqual(['Archived', 'Duplicate of first', 'First', 'No id', 'Second'])
    expect(db.prepare('SELECT description FROM cards WHERE title = \'Second\'').get()).toEqual({ description: null })
    expect(db.prepare('SELECT due_date FROM cards WHERE title = \'First\'').get()).toEqual({ due_date: '2026-05-04' })
    // JSON wins over the old columns, blank parts become null.
    expect(db.prepare('SELECT address_line_1, address_line_2, address_town, address_postcode FROM clients WHERE id = 1').get())
      .toEqual({ address_line_1: '1 High St', address_line_2: null, address_town: 'Leeds', address_postcode: 'LS1 1AA' })
    expect(db.prepare('SELECT address_line_1 FROM clients WHERE id = 2').get()).toEqual({ address_line_1: null })
    // 100.50 - 0.5 + 1 = 101
    expect((db.prepare('SELECT sum(CASE WHEN type=\'BankPayment\' THEN -amount ELSE amount END) AS total FROM pandle_transactions').get() as { total: number }).total).toBe(101)
  })

  it('detects a changed board', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db)
    seed(db)
    for (const statement of backfillStatements(convertBoards(load(db)))) db.exec(statement)
    db.exec('UPDATE cards SET title = \'Edited\' WHERE title = \'First\'')
    expect(() => verifyBoards(db)).toThrow(/Board content mismatch/)
  })

  it('rebuilds the old JSON from the tables so a rollback loses nothing it kept', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db)
    seed(db)
    const source = load(db)
    for (const statement of backfillStatements(convertBoards(source))) db.exec(statement)
    const lists = db.prepare('SELECT * FROM lists').all() as never[]
    const cards = db.prepare('SELECT * FROM cards').all() as never[]
    const rebuilt = boardsToJson(lists, cards, [{ id: 1, client: { business_name: 'Acme', business_shortname: 'acme' } }])
    expect(boardContent(rebuilt.get(1)!)).toEqual(boardContent(board))
    const first = JSON.parse(rebuilt.get(1)!)[0].items[0]
    expect(first).toMatchObject({ day: 'Monday', dayNo: 4, month: 'May', clientShortName: 'acme', assignee: 'joe@galexia.agency' })
    expect(first.dateUNIX).toBe(Date.parse('2026-05-04T00:00:00Z'))
  })

  it('stops on a malformed board instead of guessing', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db)
    seed(db)
    db.exec('UPDATE projects SET lists = \'{"not":"an array"}\' WHERE id = 3')
    expect(() => convertBoards(load(db))).toThrow()
    db.exec('UPDATE projects SET lists = \'[{\' WHERE id = 3')
    expect(() => convertBoards(load(db))).toThrow()
  })
})

describe('board tables migration', () => {
  it('keeps an existing list row and gives it a position', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db, migrations.indexOf('0004_board_tables.sql'))
    db.exec(`INSERT INTO clients (id, business_name, business_shortname) VALUES (1, 'A', 'a');
      INSERT INTO projects (id, client_id, name, status) VALUES (1, 1, 'P', 'On-Going');
      INSERT INTO lists (id, title, archived, project_id) VALUES ('stray', 'Stray', 0, 1)`)
    db.exec(readFileSync('drizzle/0004_board_tables.sql', 'utf8'))
    expect(db.prepare('SELECT id, title, position, version FROM lists').all()).toEqual([{ id: 'stray', title: 'Stray', position: 'a0', version: 1 }])
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    expect(db.prepare('SELECT version FROM projects WHERE id = 1').get()).toEqual({ version: 1 })
  })
})

describe('rollback statements', () => {
  it('writes boards larger than one D1 statement without splitting a character', () => {
    const db = new DatabaseSync(':memory:')
    migrate(db)
    db.exec('INSERT INTO clients (id, business_name, business_shortname) VALUES (1, \'A\', \'a\'); INSERT INTO projects (id, client_id, name, status) VALUES (1, 1, \'P\', \'On-Going\')')
    const json = JSON.stringify([{ id: 'l', title: '🚲'.repeat(40000), items: [] }])
    expect(Buffer.byteLength(json)).toBeGreaterThan(99000)
    const statements = rollbackStatements(new Map([[1, json]]), new Date('2026-12-15T00:00:00Z'))
    expect(statements.every(statement => Buffer.byteLength(statement) < 99000)).toBe(true)
    for (const statement of statements) db.exec(statement)
    expect(db.prepare('SELECT lists, version FROM projects WHERE id = 1').get()).toEqual({ lists: json, version: 2 })
  })
})

describe('Cloudinary copy', () => {
  const card = (id: string, description: string | null) => ({ id, description })
  const first = 'https://res.cloudinary.com/demo/image/upload/v1/BOS/one.png'
  const second = 'https://res.cloudinary.com/demo/image/upload/v1/BOS/two.jpg'
  const cards = [card('a', `<p><img src="${first}"> and <img src="${first}"></p>`), card('b', `<img src="${second}" loading="lazy">`), card('c', null), card('d', '<p>none</p>')]

  it('finds each distinct picture once and rewrites every use', () => {
    expect(cloudinaryUrls(cards)).toEqual([first, second])
    expect(rewriteDescription(cards[0]!.description!, new Map([[first, 'new-1']]))).toBe('<p><img src="/api/images/new-1"> and <img src="/api/images/new-1"></p>')
    expect(rewriteDescription(cards[1]!.description!, new Map())).toBe(cards[1]!.description)
  })

  it('copies pictures, records them, and reports a failure without losing the rest', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      if (target === first) return new Response(png)
      if (target === second) return new Response(null, { status: 404 })
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer token' })
      expect((init?.body as FormData).get('requireSignedURLs')).toBe('true')

      return Response.json({ success: true, result: { id: 'cf-1' } })
    })
    const result = await copyAll(cards, new Map(), { fetch: fetchMock as unknown as typeof fetch, accountId: 'acct', token: 'token' }, new Date('2026-12-15T00:00:00Z'))
    expect(result.failed).toEqual([{ url: second, reason: 'Download failed (404)' }])
    expect(result.mapping.get(first)).toBe('cf-1')
    expect(result.statements).toHaveLength(2)
    expect(result.statements[0]).toContain('INSERT INTO "images"')
    expect(result.statements[1]).toContain('UPDATE cards SET description=CAST(X\'')
    // A second run reuses the copy and only retries the failure.
    const again = await copyAll(cards, result.mapping, { fetch: fetchMock as unknown as typeof fetch, accountId: 'acct', token: 'token' })
    expect(again.statements).toHaveLength(1)
    expect(again.failed).toHaveLength(1)
  })

  it('refuses a file that is not an image', async () => {
    const html = vi.fn(async () => new Response('<html>login</html>'))
    await expect(copyImage(first, { fetch: html as unknown as typeof fetch, accountId: 'a', token: 't' })).rejects.toThrow('Not a PNG')
  })
})
