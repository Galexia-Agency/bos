// Version-checked reads and writes. A write names the version it was based on; if the row has moved on, nothing is
// written and the current row comes back so the caller can merge.
import { and, eq, sql } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { cards, clients, contacts, lists, products, projects } from '../../shared/db/schema'
import type { Client, Project } from '../../shared/types'
import type { Db } from './db'
import { timestamp } from './helpers'

type Table = typeof clients | typeof contacts | typeof products | typeof projects | typeof lists | typeof cards
type Row<T extends Table> = T['$inferSelect']
type Columns = { id: SQLiteColumn, version: SQLiteColumn }

const columnsOf = (table: Table) => table as unknown as Columns

export type Updated<R> = { status: 'ok', row: R } | { status: 'conflict', row: R } | { status: 'missing' }

export async function updateRecord<T extends Table>(db: Db, table: T, id: number | string, version: number, changes: Partial<T['$inferInsert']>): Promise<Updated<Row<T>>> {
  const { id: idColumn, version: versionColumn } = columnsOf(table)
  const updated = await db.update(table)
    .set({ ...changes, version: sql`${versionColumn} + 1`, updated_at: timestamp() } as never)
    .where(and(eq(idColumn, id), eq(versionColumn, version)))
    .returning()
  if (updated.length) return { status: 'ok', row: updated[0] as Row<T> }
  const [current] = await db.select().from(table as Table).where(eq(idColumn, id)).limit(1)

  return current ? { status: 'conflict', row: current as Row<T> } : { status: 'missing' }
}

export async function findRecord<T extends Table>(db: Db, table: T, id: number | string) {
  const [row] = await db.select().from(table as Table).where(eq(columnsOf(table).id, id)).limit(1)

  return row as Row<T> | undefined
}

export async function createRecord<T extends Table>(db: Db, table: T, values: Omit<T['$inferInsert'], 'created_at' | 'updated_at'>) {
  const now = timestamp()
  const [row] = await db.insert(table).values({ ...values, created_at: now, updated_at: now } as never).returning()

  return row as Row<T>
}

/** Drops the columns that only exist until the cleanup migration. */
export function toClient(row: typeof clients.$inferSelect): Client {
  const { address: _address, ...client } = row

  return client
}

export function toProject(row: typeof projects.$inferSelect): Project {
  const { lists: _lists, pandle_income_transactions: _income, pandle_expenses_transactions: _expenses, viewer: _viewer, contributor: _contributor, admin: _admin, ...project } = row

  return project
}
