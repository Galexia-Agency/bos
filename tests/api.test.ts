import { eq } from 'drizzle-orm'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cards, clients, contacts, images, lists, pandleTransactions, products, projects } from '../shared/db/schema'
import { byPosition } from '../shared/position'
import { bootstrap } from '../server/lib/bootstrap'
import { createCard, createList, deleteCard, deleteList, moveCard, moveList, updateCard, updateList } from '../server/lib/boards'
import { createContact } from '../server/lib/contacts'
import { isUniqueViolation } from '../server/lib/http'
import { useDb } from '../server/lib/db'
import { cookie, originAllowed, verifyAccess } from '../server/lib/access'
import type { Bindings } from '../server/lib/env'
import { cleanupImages, referencedImages, sniff, storeImage } from '../server/lib/images'
import { createCustomer, createProject } from '../server/lib/pandle/actions'
import { projectProfitLoss } from '../server/lib/pandle/projectProfitLoss'
import { publish } from '../server/lib/realtime'
import { createRecord, updateRecord } from '../server/lib/records'
import { temporaryD1 } from './database'

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const store = new Map<string, Uint8Array>()
const deleted: string[] = []
let counter = 0
const IMAGES = {
  hosted: {
    upload: async (data: ArrayBuffer, options?: { requireSignedURLs?: boolean }) => {
      const id = `img-${++counter}`
      store.set(id, new Uint8Array(data))

      return { id, requireSignedURLs: options?.requireSignedURLs ?? false, variants: [] }
    },
    image: (id: string) => ({
      bytes: async () => store.has(id) ? new Response(store.get(id) as unknown as BodyInit).body : null,
      delete: async () => {
        deleted.push(id)

        // A Map in a fake binding, not a SQL delete.
        // eslint-disable-next-line drizzle/enforce-delete-with-where
        return store.delete(id)
      }
    })
  }
}

let platform: Awaited<ReturnType<typeof temporaryD1>>
let env: Bindings
let db: ReturnType<typeof useDb>
const sent: string[] = []

beforeAll(async () => {
  platform = await temporaryD1()
  env = {
    ...platform.env, IMAGES, BOS_ROOM: { idFromName: () => 'bos', get: () => ({ broadcast: async (message: string) => { sent.push(message) } }) },
    GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', GOOGLE_REFRESH_TOKEN: 'x',
    PANDLE_USERNAME: 'user', PANDLE_PASSWORD: 'pass', PANDLE_COMPANY_ID: '9', PANDLE_COMPANY_INCORPORATION: '2020-01-01'
  } as unknown as Bindings
  db = useDb(env)
  await db.insert(clients).values({ id: 1, business_name: 'Acme', business_shortname: 'acme', billing_email: 'bill@acme.test', address_line_1: '1 High St', address_town: 'Leeds', address_county: 'West Yorkshire', address_postcode: 'LS1 1AA', address_country: 'UK' })
  await db.insert(projects).values({ id: 1, client_id: 1, name: 'Site', status: 'On-Going' })
}, 60000)
afterAll(async () => platform?.dispose())
afterEach(() => vi.unstubAllGlobals())

const inOrder = <T extends { position: string, id: string }>(rows: T[]) => [...rows].sort(byPosition)

describe('version-checked writes', () => {
  it('recognises a duplicate shortname through the driver error', async () => {
    const error = await db.insert(clients).values({ business_name: 'Again', business_shortname: 'acme' }).then(() => null, (caught: unknown) => caught)
    expect(isUniqueViolation(error)).toBe(true)
    expect(isUniqueViolation(new Error('something else'))).toBe(false)
  })

  it('rejects a stale write and hands back the current row', async () => {
    const product = await createRecord(db, products, { name: 'Care plan', type: 'Monthly', price: '9.00' })
    expect(product.version).toBe(1)
    const first = await updateRecord(db, products, product.id, 1, { price: '10.00' })
    expect(first).toMatchObject({ status: 'ok', row: { price: '10.00', version: 2 } })
    const stale = await updateRecord(db, products, product.id, 1, { name: 'Changed' })
    expect(stale).toMatchObject({ status: 'conflict', row: { name: 'Care plan', price: '10.00', version: 2 } })
    expect(await updateRecord(db, products, 9999, 1, {})).toEqual({ status: 'missing' })
  })
})

describe('lists and cards', () => {
  it('keeps order through creation and moves, with one row rewritten per move', async () => {
    const a = (await createList(db, 1, { title: 'A' }))!
    const b = (await createList(db, 1, { title: 'B' }))!
    const c = (await createList(db, 1, { title: 'C' }))!
    expect(inOrder([c, a, b]).map(row => row.title)).toEqual(['A', 'B', 'C'])
    await moveList(db, c.id, null)
    await moveList(db, a.id, b.id)
    const rows = await db.select().from(lists).where(eq(lists.project_id, 1))
    expect(inOrder(rows).map(row => row.title)).toEqual(['C', 'B', 'A'])
    await expect(moveList(db, a.id, 'nope')).rejects.toMatchObject({ statusCode: 400 })
    expect(await moveList(db, 'missing', null)).toBeNull()
    expect(await createList(db, 999, { title: 'Nowhere' })).toBeNull()
  })

  it('moves cards between lists and survives two moves into the same slot', async () => {
    const from = (await createList(db, 1, { title: 'From' }))!
    const to = (await createList(db, 1, { title: 'To' }))!
    const [one, two, three] = [await createCard(db, from.id, { title: 'One' }), await createCard(db, from.id, { title: 'Two' }), await createCard(db, from.id, { title: 'Three' })]
    await moveCard(db, three!.id, to.id, null)
    await moveCard(db, one!.id, to.id, null)
    // Both landed first in `to`; the tie is broken by id, the same way on every client.
    const rows = inOrder(await db.select().from(cards).where(eq(cards.list_id, to.id)))
    expect(rows).toHaveLength(2)
    expect(new Set(rows.map(row => row.id))).toEqual(new Set([one!.id, three!.id]))
    expect(await moveCard(db, two!.id, 'missing', null)).toEqual({ status: 'missing-list' })
    expect(await moveCard(db, 'missing', to.id, null)).toEqual({ status: 'missing' })
  })

  it('clears due dates when a card or a whole list is archived', async () => {
    const list = (await createList(db, 1, { title: 'Dated' }))!
    const card = (await createCard(db, list.id, { title: 'Due', due_date: '2026-05-04' }))!
    const other = (await createCard(db, list.id, { title: 'Also due', due_date: '2026-05-05' }))!
    const archived = await updateCard(db, card.id, card.version, { archived: 1 })
    expect(archived).toMatchObject({ status: 'ok', row: { archived: 1, due_date: null, version: 2 } })
    const result = await updateList(db, list.id, list.version, { archived: 1 })
    expect(result.result).toMatchObject({ status: 'ok', row: { archived: 1 } })
    expect(result.cards.map(row => row.id)).toEqual([other.id])
    expect(result.cards[0]).toMatchObject({ due_date: null, version: 2 })
  })

  it('normalises empty descriptions and deletes lists with their cards', async () => {
    const list = (await createList(db, 1, { title: 'Doomed' }))!
    const card = (await createCard(db, list.id, { title: 'Card', description: '<p></p>' }))!
    expect(card.description).toBeNull()
    expect((await deleteList(db, list.id))?.id).toBe(list.id)
    expect(await db.select().from(cards).where(eq(cards.id, card.id))).toEqual([])
    expect(await deleteList(db, list.id)).toBeNull()
    expect(await deleteCard(db, 'missing')).toBeNull()
  })

  it('bootstraps the whole app without legacy columns, boards in order', async () => {
    const data = await bootstrap(db)
    expect(data.projects[0]).not.toHaveProperty('lists')
    expect(data.projects[0]).not.toHaveProperty('admin')
    expect(data.clients[0]).not.toHaveProperty('address')
    expect(data.clients[0]).toMatchObject({ business_shortname: 'acme', version: 1 })
    expect(data.lists.length).toBeGreaterThan(3)
    expect(Object.keys(data.syncs)).toEqual([])
  })
})

describe('images', () => {
  it('detects real image types and refuses anything else', async () => {
    expect(sniff(png)).toBe('image/png')
    expect(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(sniff(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull()
    await expect(storeImage(db, env, new TextEncoder().encode('<svg></svg>').buffer as ArrayBuffer)).rejects.toMatchObject({ statusCode: 415 })
    await expect(storeImage(db, env, new ArrayBuffer(10 * 1024 * 1024 + 1))).rejects.toMatchObject({ statusCode: 413 })
    await expect(storeImage(db, env, new ArrayBuffer(0))).rejects.toMatchObject({ statusCode: 400 })
    const stored = await storeImage(db, env, png.buffer as ArrayBuffer, 'a.png')
    expect(stored.url).toBe(`/api/images/${stored.id}`)
  })

  it('finds referenced images in descriptions', () => {
    expect([...referencedImages(['<img src="/api/images/abc-1"><img src="/api/images/def_2">', null, 'none'])]).toEqual(['abc-1', 'def_2'])
  })

  it('deletes uploads unused for a week and keeps and refreshes those in use', async () => {
    const day = 86400000
    const now = Date.parse('2026-12-15T00:00:00Z')
    const old = await storeImage(db, env, png.buffer as ArrayBuffer, undefined, now - 10 * day)
    const used = await storeImage(db, env, png.buffer as ArrayBuffer, undefined, now - 10 * day)
    const fresh = await storeImage(db, env, png.buffer as ArrayBuffer, undefined, now - 1 * day)
    const list = (await createList(db, 1, { title: 'Pictures' }))!
    await createCard(db, list.id, { title: 'With picture', description: `<p><img src="${used.url}"></p>` })
    const result = await cleanupImages(db, env, now)
    expect(deleted).toContain(old.id)
    expect(deleted).not.toContain(used.id)
    expect(deleted).not.toContain(fresh.id)
    expect(result.deleted).toBeGreaterThanOrEqual(1)
    expect(await db.select().from(images).where(eq(images.id, old.id))).toEqual([])
    expect((await db.select().from(images).where(eq(images.id, used.id)))[0]!.last_referenced_at).toBe('2026-12-15 00:00:00.000')
  })
})

describe('Pandle ledger and writes', () => {
  const income = { data: [
    { id: '1', attributes: { 'total-amount': '10.00', type: 'Invoice', date: '2026-01-01' } },
    { id: '2', attributes: { 'total-amount': '2.50', type: 'BankPayment', date: '2026-01-02' } }
  ] }
  const expenses = { data: [{ attributes: { 'total-amount': '4', type: 'Bill' } }] }

  it('replaces a project ledger with one row per transaction and updates the totals', async () => {
    await db.insert(projects).values({ id: 2, client_id: 1, name: 'Ledger', status: 'On-Going', pandle_id: '77' })
    const progress = vi.fn()
    await projectProfitLoss(db, async path => path.includes('income') ? income : expenses, progress)
    expect(progress).toHaveBeenCalledTimes(1)
    const rows = await db.select().from(pandleTransactions).where(eq(pandleTransactions.project_id, 2))
    expect(rows.map(row => [row.kind, row.transaction_id, row.amount])).toEqual([['income', '1', '10.00'], ['income', '2', '2.50'], ['expense', 'expense-0', '4']])
    expect((await db.select().from(projects).where(eq(projects.id, 2)))[0]).toMatchObject({ pandle_income: '7.5', pandle_expenses: '4', version: 2 })
    await projectProfitLoss(db, async path => path.includes('income') ? { data: [income.data[0]] } : { data: [] }, vi.fn())
    expect(await db.select().from(pandleTransactions).where(eq(pandleTransactions.project_id, 2))).toHaveLength(1)
  })

  function stubPandle(writeStatus = 200) {
    const writes: { url: string, body: unknown }[] = []
    const mock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('sign_in')) return new Response(null, { headers: { client: 'c', uid: 'u', 'access-token': 'x' } })
      writes.push({ url, body: JSON.parse(String(init?.body)) })

      return writeStatus === 200 ? Response.json({ data: { id: 55 } }) : new Response(null, { status: writeStatus })
    })
    vi.stubGlobal('fetch', mock)

    return writes
  }

  it('creates a customer and a project with the same payload as before', async () => {
    const writes = stubPandle()
    const [client] = await db.select().from(clients).where(eq(clients.id, 1))
    expect(await createCustomer(env, client!)).toBe('55')
    expect(writes[0]!.url).toContain('/companies/9/customers')
    expect(writes[0]!.body).toMatchObject({ customer: { customer_ref: 'acme', nominal_account_id: 2166632, email: 'bill@acme.test', address_attributes: { town_city: 'Leeds' } } })
    const [project] = await db.select().from(projects).where(eq(projects.id, 1))
    await expect(createProject(env, client!, project!)).rejects.toMatchObject({ statusCode: 422 })
    expect(await createProject(env, { ...client!, pandle_id: '12' }, project!, new Date('2026-03-04T00:00:00Z'))).toBe('55')
    expect(writes[1]!.body).toEqual({ project: { name: 'acme-site', status: 'Open', date_started: '4/3/2026' } })
  })

  it('says what is missing and never retries a write', async () => {
    const writes = stubPandle(503)
    const [client] = await db.select().from(clients).where(eq(clients.id, 1))
    await expect(createCustomer(env, { ...client!, billing_email: null, address_postcode: '' })).rejects.toMatchObject({ statusCode: 422, statusMessage: expect.stringContaining('Billing Email, Postcode') })
    await expect(createCustomer(env, { ...client!, pandle_id: '1' })).rejects.toMatchObject({ statusCode: 409 })
    await expect(createCustomer(env, client!)).rejects.toMatchObject({ statusCode: 502 })
    expect(writes).toHaveLength(1)
  })
})

describe('contacts', () => {
  it('creates a Google contact once and returns the same contact for an identical retry', async () => {
    const mock = vi.fn(async (url: string) => url.endsWith('/token')
      ? Response.json({ access_token: 'x' })
      : Response.json({ resourceName: 'people/c1', metadata: { sources: [{ etag: 'v' }] } }))
    vi.stubGlobal('fetch', mock)
    const input = { client_id: 1, f_name: 'Sam', email: 'sam@acme.test' }
    const first = await createContact(db, env, input)
    const again = await createContact(db, env, input)
    expect(first).toMatchObject({ f_name: 'Sam', google_contact_id: 'people/c1', version: 1 })
    expect(again.id).toBe(first.id)
    expect(await db.select().from(contacts)).toHaveLength(1)
    expect(mock.mock.calls.filter(([url]) => String(url).includes('createContact'))).toHaveLength(1)
    await expect(createContact(db, env, { ...input, client_id: 404, email: 'x@y.test' })).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('realtime and access', () => {
  it('publishes events and never fails a write when the room is down', async () => {
    sent.length = 0
    await publish(env, { type: 'sync.finished', job: 'monthly-stats' }, { type: 'card.deleted', id: 'c', list_id: 'l' })
    expect(sent.map(message => JSON.parse(message).type)).toEqual(['sync.finished', 'card.deleted'])
    const broken = { BOS_ROOM: { idFromName: () => 'bos', get: () => ({ broadcast: async () => { throw new Error('down') } }) } } as unknown as Bindings
    await expect(publish(broken, { type: 'sync.finished', job: 'monthly-stats' })).resolves.toBeUndefined()
  })

  it('verifies Access tokens and only allows same-origin writes', async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
    const config = { BOS_ENV: 'local', ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'aud', ALLOWED_ORIGINS: 'http://localhost:3000', LOCAL_PUBLIC_JWK: JSON.stringify(await exportJWK(publicKey)) }
    const sign = (audience: string) => new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('me').setIssuer('https://t.cloudflareaccess.com').setAudience(audience).setExpirationTime('5m').sign(privateKey)
    expect(await verifyAccess(await sign('aud'), config)).toBe(true)
    expect(await verifyAccess(await sign('other'), config)).toBe(false)
    expect(await verifyAccess(null, config)).toBe(false)
    expect(originAllowed('https://bos.example', 'https://bos.example', config)).toBe(true)
    expect(originAllowed('http://localhost:3000', 'https://bos.example', config)).toBe(true)
    expect(originAllowed('https://evil.example', 'https://bos.example', config)).toBe(false)
    expect(originAllowed(null, 'https://bos.example', config)).toBe(false)
    expect(cookie('a=1; CF_Authorization=tok; b=2', 'CF_Authorization')).toBe('tok')
    expect(cookie(null, 'CF_Authorization')).toBeNull()
  })
})
