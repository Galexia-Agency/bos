// Moves boards from the old `projects.lists` JSON blob into the `lists` and `cards` tables, and back.
// Everything here is pure or works on an in-memory SQLite copy, so it can be rehearsed without touching D1.
import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Decimal } from 'decimal.js'
import { z } from 'zod'
import { initialPositions } from '../../shared/position'
import type { NewCard, NewList } from '../../shared/types'
import { insert, literal } from './convert'

export const addressColumns = {
  line1: 'address_line_1', line2: 'address_line_2', line3: 'address_line_3',
  town: 'address_town', county: 'address_county', postcode: 'address_postcode', country: 'address_country'
} as const
type AddressColumn = typeof addressColumns[keyof typeof addressColumns]

export interface SourceProject {
  id: number
  lists: string | null
  pandle_income_transactions: string | null
  pandle_expenses_transactions: string | null
  pandle_income: string | null
  pandle_expenses: string | null
  created_at: string | null
  updated_at: string | null
}
export type SourceClient = { id: number, business_name: string, business_shortname: string, address: string | null } & Record<AddressColumn, string | null>
export interface TransactionRow {
  project_id: number
  kind: 'income' | 'expense'
  transaction_id: string
  date: string | null
  type: string
  amount: string
  raw: string
}

const optionalText = z.string().nullish()
const card = z.looseObject({
  id: z.union([z.string(), z.number()]).nullish(), title: optionalText, description: optionalText, date: optionalText,
  archived: z.boolean().nullish(), createdDate: z.number().nullish(), updatedDate: z.number().nullish(), assignee: optionalText
})
const list = z.looseObject({
  id: z.union([z.string(), z.number()]).nullish(), title: optionalText, archived: z.boolean().nullish(), items: z.array(card).nullish()
})
const board = z.array(list)
const amount = z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d+)?$/)])
const transactions = z.array(z.looseObject({
  id: z.union([z.string(), z.number()]).nullish(),
  attributes: z.looseObject({ 'total-amount': amount, type: z.string().min(1), date: optionalText })
}))

export const formatTimestamp = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, -1)
const emptyDescription = (value: string | null | undefined) => !value || ['', '<p></p>'].includes(value.trim())

export interface Report {
  projectsWithBoards: number
  lists: number
  cards: number
  renamedListIds: number
  renamedCardIds: number
  missingIds: number
  untitled: number
  droppedAssignees: number
  cloudinaryCards: number
  base64Cards: number
  emptyDescriptions: number
  badDates: number
  transactions: number
  transactionsWithoutId: number
  totalsDifferFromStored: number
  clientsWithAddress: number
  addressesDifferFromColumns: number
}

export interface Backfill {
  lists: NewList[]
  cards: NewCard[]
  transactions: TransactionRow[]
  addresses: ({ id: number } & Partial<Record<AddressColumn, string | null>>)[]
  report: Report
}

function parseJson(value: string | null | undefined) {
  if (!value || !value.trim()) return null

  return JSON.parse(value) as unknown
}

export function convertBoards(input: { projects: SourceProject[], clients: SourceClient[], now?: Date, newId?: () => string }): Backfill {
  const newId = input.newId ?? randomUUID
  const fallback = formatTimestamp((input.now ?? new Date()).getTime())
  const report: Report = {
    projectsWithBoards: 0, lists: 0, cards: 0, renamedListIds: 0, renamedCardIds: 0, missingIds: 0, untitled: 0,
    droppedAssignees: 0, cloudinaryCards: 0, base64Cards: 0, emptyDescriptions: 0, badDates: 0, transactions: 0,
    transactionsWithoutId: 0, totalsDifferFromStored: 0, clientsWithAddress: 0, addressesDifferFromColumns: 0
  }
  const out: Backfill = { lists: [], cards: [], transactions: [], addresses: [], report }
  const listIds = new Set<string>()
  const cardIds = new Set<string>()
  const unique = (raw: string | number | null | undefined, seen: Set<string>, renamed: 'renamedListIds' | 'renamedCardIds') => {
    let id = raw == null || raw === '' ? '' : String(raw)
    if (!id) report.missingIds++
    else if (seen.has(id)) report[renamed]++
    if (!id || seen.has(id)) id = newId()
    seen.add(id)

    return id
  }

  for (const project of input.projects) {
    const parsed = board.parse(parseJson(project.lists) ?? [])
    if (parsed.length) report.projectsWithBoards++
    const created = project.created_at ?? project.updated_at ?? fallback
    const updated = project.updated_at ?? created
    const listPositions = initialPositions(parsed.length)
    parsed.forEach((source, listIndex) => {
      const listId = unique(source.id, listIds, 'renamedListIds')
      if (!source.title) report.untitled++
      out.lists.push({
        id: listId, project_id: project.id, title: source.title ?? '', archived: source.archived ? 1 : 0,
        position: listPositions[listIndex]!, version: 1, created_at: created, updated_at: updated
      })
      report.lists++
      const items = source.items ?? []
      const positions = initialPositions(items.length)
      items.forEach((item, index) => {
        if (!item.title) report.untitled++
        if (item.assignee && item.assignee !== 'joe@galexia.agency') report.droppedAssignees++
        const description = emptyDescription(item.description) ? null : item.description!
        if (item.description && !description) report.emptyDescriptions++
        if (description?.includes('res.cloudinary.com')) report.cloudinaryCards++
        if (description && /src=["']data:/i.test(description)) report.base64Cards++
        let due: string | null = null
        if (item.date) {
          due = /^\d{4}-\d{2}-\d{2}/.test(item.date) ? item.date.slice(0, 10) : null
          if (!due) report.badDates++
        }
        const createdAt = item.createdDate ? formatTimestamp(item.createdDate) : created
        out.cards.push({
          id: unique(item.id, cardIds, 'renamedCardIds'), list_id: listId, title: item.title ?? '', description, due_date: due,
          archived: item.archived ? 1 : 0, position: positions[index]!, version: 1, created_at: createdAt,
          updated_at: item.updatedDate ? formatTimestamp(item.updatedDate) : createdAt
        })
        report.cards++
      })
    })

    for (const [kind, json, stored] of [['income', project.pandle_income_transactions, project.pandle_income], ['expense', project.pandle_expenses_transactions, project.pandle_expenses]] as const) {
      const parsedTransactions = transactions.parse(parseJson(json) ?? [])
      let total = new Decimal(0)
      const seen = new Set<string>()
      parsedTransactions.forEach((item, index) => {
        let transactionId = item.id == null ? '' : String(item.id)
        if (!transactionId || seen.has(transactionId)) {
          report.transactionsWithoutId++
          transactionId = `${kind}-${index}`
        }
        seen.add(transactionId)
        const attrs = item.attributes
        total = attrs.type === 'BankPayment' ? total.minus(attrs['total-amount']) : total.plus(attrs['total-amount'])
        out.transactions.push({
          project_id: project.id, kind, transaction_id: transactionId, date: attrs.date ?? null, type: attrs.type,
          amount: String(attrs['total-amount']), raw: JSON.stringify(item)
        })
        report.transactions++
      })
      if (parsedTransactions.length && stored != null && !total.equals(stored)) report.totalsDifferFromStored++
    }
  }

  for (const client of input.clients) {
    if (!client.address || !client.address.trim()) continue
    const address = z.record(z.string(), z.unknown()).parse(JSON.parse(client.address))
    report.clientsWithAddress++
    const row: { id: number } & Partial<Record<AddressColumn, string | null>> = { id: client.id }
    let differs = false
    for (const [key, column] of Object.entries(addressColumns) as [keyof typeof addressColumns, AddressColumn][]) {
      const value = typeof address[key] === 'string' && address[key].trim() ? address[key].trim() : null
      if ((client[column] ?? '') !== (value ?? '')) differs = true
      row[column] = value
    }
    if (differs) report.addressesDifferFromColumns++
    out.addresses.push(row)
  }

  return out
}

/** SQL that applies a backfill. Table rows go in before the address updates so a failure leaves nothing half-linked. */
export function backfillStatements(backfill: Backfill) {
  const statements = [
    ...backfill.lists.map(row => insert('lists', row as never)),
    ...backfill.cards.map(row => insert('cards', row as never)),
    ...backfill.transactions.map(row => insert('pandle_transactions', row as never)),
    ...backfill.addresses.map(({ id, ...columns }) =>
      `UPDATE clients SET ${Object.entries(columns).map(([column, value]) => `"${column}"=${literal(value ?? null)}`).join(',')} WHERE id=${literal(id)};`)
  ]
  if (statements.some(statement => Buffer.byteLength(statement) > 99000)) throw new Error('A row is too large for one D1 statement')

  return statements
}

// ---- Rollback: rebuild the old JSON from the tables ------------------------------------------------------

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const owner = 'joe@galexia.agency'

export function boardsToJson(
  lists: NewList[], cards: NewCard[], projects: { id: number, client: { business_name: string, business_shortname: string } }[]
) {
  const byList = Map.groupBy(cards, row => row.list_id)
  const byProject = Map.groupBy(lists, row => row.project_id)
  const sorted = <T extends { position: string }>(rows: T[] = []) => [...rows].sort((a, b) => a.position < b.position ? -1 : a.position > b.position ? 1 : 0)
  const result = new Map<number, string>()
  for (const project of projects) {
    result.set(project.id, JSON.stringify(sorted(byProject.get(project.id)).map(row => ({
      id: row.id,
      title: row.title,
      items: sorted(byList.get(row.id)).map(item => {
        const due = item.due_date ? new Date(`${item.due_date}T00:00:00Z`) : null
        const createdAt = Date.parse(`${item.created_at.replace(' ', 'T')}Z`)
        const updatedAt = Date.parse(`${item.updated_at.replace(' ', 'T')}Z`)

        return {
          id: item.id, title: item.title, description: item.description ?? '', date: item.due_date ?? null,
          dateUNIX: due ? Number(due) : null, dayNo: due ? due.getUTCDate() : null, day: due ? days[due.getUTCDay()] : null,
          month: due ? months[due.getUTCMonth()] : null, createdDate: createdAt, updatedDate: updatedAt,
          clientName: project.client.business_name, clientShortName: project.client.business_shortname,
          updatedBy: owner, assignee: owner, ...(item.archived ? { archived: true } : {})
        }
      }),
      archived: row.archived === 1
    }))))
  }

  return result
}

// ---- Verification ----------------------------------------------------------------------------------------

/** What a board means, without ids: titles, order, dates and archive flags. Used to compare JSON with tables. */
export function boardContent(json: string | null) {
  return board.parse(parseJson(json) ?? []).map(source => ({
    title: source.title ?? '', archived: source.archived === true,
    cards: (source.items ?? []).map(item => ({
      title: item.title ?? '', description: emptyDescription(item.description) ? null : item.description!,
      date: item.date && /^\d{4}-\d{2}-\d{2}/.test(item.date) ? item.date.slice(0, 10) : null, archived: item.archived === true
    }))
  }))
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export interface Verified { projects: number, lists: number, cards: number, transactions: number }

/** Checks the tables in `db` against the JSON still held in `projects`. Throws on the first difference. */
export function verifyBoards(db: DatabaseSync): Verified {
  if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign key violation')
  const projects = db.prepare('SELECT id, lists, pandle_income_transactions, pandle_expenses_transactions, pandle_income, pandle_expenses FROM projects ORDER BY id').all() as unknown as SourceProject[]
  const listsOf = db.prepare('SELECT id, title, archived FROM lists WHERE project_id = ? ORDER BY position COLLATE BINARY')
  const cardsOf = db.prepare('SELECT title, description, due_date, archived FROM cards WHERE list_id = ? ORDER BY position COLLATE BINARY')
  const transactionsOf = db.prepare('SELECT kind, transaction_id, type, amount FROM pandle_transactions WHERE project_id = ? ORDER BY kind, id')
  const totals: Verified = { projects: 0, lists: 0, cards: 0, transactions: 0 }
  for (const project of projects) {
    const actual = (listsOf.all(project.id) as { id: string, title: string, archived: number }[]).map(row => ({
      title: row.title, archived: row.archived === 1,
      cards: (cardsOf.all(row.id) as { title: string, description: string | null, due_date: string | null, archived: number }[]).map(card => ({
        title: card.title, description: card.description, date: card.due_date, archived: card.archived === 1
      }))
    }))
    if (hash(actual) !== hash(boardContent(project.lists))) throw new Error(`Board content mismatch in project ${project.id}`)
    totals.projects++
    totals.lists += actual.length
    totals.cards += actual.reduce((sum, row) => sum + row.cards.length, 0)

    const rows = transactionsOf.all(project.id) as { kind: string, transaction_id: string, type: string, amount: string }[]
    for (const [kind, json, stored] of [['income', project.pandle_income_transactions, project.pandle_income], ['expense', project.pandle_expenses_transactions, project.pandle_expenses]] as const) {
      const expected = transactions.parse(parseJson(json) ?? [])
      const own = rows.filter(row => row.kind === kind)
      if (own.length !== expected.length) throw new Error(`Transaction count mismatch in project ${project.id}`)
      const sum = (items: { type: string, amount: string | number }[]) =>
        items.reduce((total, item) => item.type === 'BankPayment' ? total.minus(item.amount) : total.plus(item.amount), new Decimal(0))
      if (!sum(own).equals(sum(expected.map(item => ({ type: item.attributes.type, amount: item.attributes['total-amount'] }))))) {
        throw new Error(`Transaction total mismatch in project ${project.id}`)
      }
      void stored
      totals.transactions += own.length
    }
  }
  const cardCount = (db.prepare('SELECT count(*) AS n FROM cards').get() as { n: number }).n
  const distinct = (db.prepare('SELECT count(DISTINCT id) AS n FROM cards').get() as { n: number }).n
  if (cardCount !== totals.cards || distinct !== cardCount) throw new Error('Card count or id mismatch')

  return totals
}

/** UPDATE statements that restore `projects.lists`. D1 caps a statement at 100 KB, so big boards are written in appended parts. */
export function rollbackStatements(boards: Map<number, string>, now = new Date()) {
  const bump = literal(formatTimestamp(now.getTime()))
  const statements: string[] = []
  for (const [id, json] of boards) {
    const bytes = Buffer.from(json)
    if (bytes.length <= 40000) {
      statements.push(`UPDATE projects SET lists=${literal(json)}, version=version+1, updated_at=${bump} WHERE id=${id};`)
      continue
    }
    statements.push(`UPDATE projects SET lists='' WHERE id=${id};`)
    for (let start = 0; start < bytes.length;) {
      let end = Math.min(start + 40000, bytes.length)
      while (end < bytes.length && (bytes[end]! & 192) === 128) end--
      statements.push(`UPDATE projects SET lists=lists || ${literal(bytes.subarray(start, end).toString())} WHERE id=${id};`)
      start = end
    }
    statements.push(`UPDATE projects SET version=version+1, updated_at=${bump} WHERE id=${id};`)
  }

  return statements
}
