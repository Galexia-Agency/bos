// Lists and cards. Order is a fractional `position`, so moving an item rewrites only that item.
import { and, asc, eq, isNotNull, ne, sql } from 'drizzle-orm'
import { createError } from 'h3'
import { cards, lists, projects } from '../../shared/db/schema'
import { between } from '../../shared/position'
import type { Card, List } from '../../shared/types'
import type { Db } from './db'
import { timestamp } from './helpers'
import { createRecord, findRecord, updateRecord } from './records'

const binary = (column: unknown) => sql`${column} COLLATE BINARY`
const emptyDescription = (value: string | null | undefined) => !value || ['', '<p></p>'].includes(value.trim())
export const cleanDescription = (value: string | null | undefined) => emptyDescription(value) ? null : value!

/** The position that puts an item directly after `previousId` (or first when null) among `siblings`, which must be sorted. */
function positionAfter(siblings: { id: string, position: string }[], previousId: string | null) {
  if (previousId === null) return between(null, siblings[0]?.position ?? null)
  const index = siblings.findIndex(sibling => sibling.id === previousId)
  if (index === -1) throw createError({ statusCode: 400, statusMessage: 'Unknown previous item' })

  return between(siblings[index]!.position, siblings[index + 1]?.position ?? null)
}

const listSiblings = (db: Db, projectId: number, except?: string) => db.select({ id: lists.id, position: lists.position }).from(lists)
  .where(except ? and(eq(lists.project_id, projectId), ne(lists.id, except)) : eq(lists.project_id, projectId))
  .orderBy(asc(binary(lists.position)), asc(lists.id))

const cardSiblings = (db: Db, listId: string, except?: string) => db.select({ id: cards.id, position: cards.position }).from(cards)
  .where(except ? and(eq(cards.list_id, listId), ne(cards.id, except)) : eq(cards.list_id, listId))
  .orderBy(asc(binary(cards.position)), asc(cards.id))

export async function createList(db: Db, projectId: number, input: { title: string }) {
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!project) return null
  const siblings = await listSiblings(db, projectId)

  return createRecord(db, lists, {
    id: crypto.randomUUID(), project_id: projectId, title: input.title, archived: 0,
    position: between(siblings.at(-1)?.position ?? null, null)
  })
}

/** Archiving a list also clears its cards' due dates, as archived work must not show as overdue. */
export async function updateList(db: Db, id: string, version: number, changes: { title?: string, archived?: number }) {
  const result = await updateRecord(db, lists, id, version, changes)
  let changedCards: Card[] = []
  if (result.status === 'ok' && changes.archived === 1) {
    changedCards = await db.update(cards).set({ due_date: null, version: sql`${cards.version} + 1`, updated_at: timestamp() })
      .where(and(eq(cards.list_id, id), isNotNull(cards.due_date))).returning()
  }

  return { result, cards: changedCards }
}

export async function moveList(db: Db, id: string, previousId: string | null) {
  const list = await findRecord(db, lists, id)
  if (!list) return null
  const position = positionAfter(await listSiblings(db, list.project_id, id), previousId)
  const [row] = await db.update(lists).set({ position, version: sql`${lists.version} + 1`, updated_at: timestamp() }).where(eq(lists.id, id)).returning()

  return row as List
}

export async function deleteList(db: Db, id: string) {
  const list = await findRecord(db, lists, id)
  if (!list) return null
  await db.batch([db.delete(cards).where(eq(cards.list_id, id)), db.delete(lists).where(eq(lists.id, id))])

  return list
}

export async function createCard(db: Db, listId: string, input: { title: string, description?: string | null, due_date?: string | null }) {
  const list = await findRecord(db, lists, listId)
  if (!list) return null
  const siblings = await cardSiblings(db, listId)

  return createRecord(db, cards, {
    id: crypto.randomUUID(), list_id: listId, title: input.title, description: cleanDescription(input.description),
    due_date: input.due_date ?? null, archived: 0, position: between(siblings.at(-1)?.position ?? null, null)
  })
}

/** Archiving a card clears its due date. */
export async function updateCard(db: Db, id: string, version: number, changes: { title?: string, description?: string | null, due_date?: string | null, archived?: number }) {
  const next = { ...changes }
  if ('description' in next) next.description = cleanDescription(next.description)
  if (next.archived === 1) next.due_date = null

  return updateRecord(db, cards, id, version, next)
}

export async function moveCard(db: Db, id: string, listId: string, previousId: string | null) {
  const card = await findRecord(db, cards, id)
  if (!card) return { status: 'missing' as const }
  if (!await findRecord(db, lists, listId)) return { status: 'missing-list' as const }
  const position = positionAfter(await cardSiblings(db, listId, id), previousId)
  const [row] = await db.update(cards).set({ list_id: listId, position, version: sql`${cards.version} + 1`, updated_at: timestamp() }).where(eq(cards.id, id)).returning()

  return { status: 'ok' as const, row: row as Card }
}

export async function deleteCard(db: Db, id: string) {
  const card = await findRecord(db, cards, id)
  if (!card) return null
  await db.delete(cards).where(eq(cards.id, id))

  return card
}
