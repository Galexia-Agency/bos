import { eq, sql } from 'drizzle-orm'
import { createError } from 'h3'
import { clients, contactOps, contacts } from '../../shared/db/schema'
import type { Contact } from '../../shared/types'
import type { Db } from './db'
import type { Bindings } from './env'
import { syncContact } from './google/contacts'
import { timestamp } from './helpers'
import { withLock } from './locks'
import { findRecord, updateRecord, type Updated } from './records'
import type { z } from 'zod'
import type { contactInsert, contactUpdate } from './validation'

type NewContact = z.output<typeof contactInsert>
type ContactChanges = Omit<z.output<typeof contactUpdate>, 'id' | 'version'>

const addressOf = (client?: typeof clients.$inferSelect) => client && [client.address_line_1, client.address_line_2, client.address_line_3, client.address_town, client.address_county, client.address_postcode, client.address_country].some(Boolean)
  ? { line1: client.address_line_1, line2: client.address_line_2, line3: client.address_line_3, town: client.address_town, county: client.address_county, postcode: client.address_postcode, country: client.address_country }
  : undefined

/** Contacts are mirrored into Google Contacts. The lock keeps two edits from racing the same Google person. */
export async function createContact(db: Db, env: Bindings, input: NewContact): Promise<Contact> {
  const client = await findRecord(db, clients, input.client_id)
  if (!client) throw createError({ statusCode: 400, statusMessage: 'Unknown client' })

  return withLock(db, 'google', async () => {
    const result = await syncContact(db, env, { ...input, org: client.business_name, address: addressOf(client) }, null)
    // The same create already ran (a retry after a timeout): return that contact rather than a duplicate.
    if ('existing' in result && result.existing) {
      const existing = await findRecord(db, contacts, result.existing)
      if (existing) return existing
    }
    const now = timestamp()
    const insert = db.insert(contacts).values({ ...input, google_contact_id: result.resource, created_at: now, updated_at: now }).returning()
    const key = (result as { key?: string }).key
    if (!key) return (await insert)[0]!
    const [inserted] = await db.batch([insert, db.update(contactOps).set({ contact_id: sql`last_insert_rowid()` }).where(eq(contactOps.key, key))])

    return inserted[0]!
  }, 120000)
}

export async function updateContact(db: Db, env: Bindings, id: number, version: number, changes: ContactChanges): Promise<Updated<Contact>> {
  return withLock(db, 'google', async () => {
    const prior = await findRecord(db, contacts, id)
    if (!prior) return { status: 'missing' } as const
    // A stale edit is turned away before anything is sent to Google.
    if (prior.version !== version) return { status: 'conflict', row: prior } as const
    const client = await findRecord(db, clients, prior.client_id)
    const result = await syncContact(db, env, { ...prior, ...changes, org: client?.business_name, address: addressOf(client) }, prior.google_contact_id)
    const updated = await updateRecord(db, contacts, id, version, { ...changes, google_contact_id: result.resource })
    const key = (result as { key?: string }).key
    if (updated.status === 'ok' && key) await db.update(contactOps).set({ contact_id: id }).where(eq(contactOps.key, key))

    return updated
  }, 120000)
}
