// Everything the app needs on first load, in one round trip. Transactions and images load on demand.
import { getTableColumns, eq, sql } from 'drizzle-orm'
import { cards, clients, contacts, lists, pandleDashboard, products, projects, runs } from '../../shared/db/schema'
import type { Bootstrap, Client, Project } from '../../shared/types'
import type { Db } from './db'

const { address: _address, ...clientColumns } = getTableColumns(clients)
const { lists: _lists, pandle_income_transactions: _income, pandle_expenses_transactions: _expenses, viewer: _viewer, contributor: _contributor, admin: _admin, ...projectColumns } = getTableColumns(projects)
void [_address, _lists, _income, _expenses, _viewer, _contributor, _admin]

export async function bootstrap(db: Db, incorporation = ''): Promise<Bootstrap> {
  const [clientRows, contactRows, productRows, projectRows, listRows, cardRows, months, syncs] = await db.batch([
    db.select(clientColumns).from(clients).orderBy(clients.business_shortname),
    db.select().from(contacts).orderBy(contacts.id),
    db.select().from(products).orderBy(products.id),
    db.select(projectColumns).from(projects).orderBy(projects.id),
    db.select().from(lists).orderBy(lists.project_id, sql`${lists.position} COLLATE BINARY`, lists.id),
    db.select().from(cards).orderBy(cards.list_id, sql`${cards.position} COLLATE BINARY`, cards.id),
    db.select().from(pandleDashboard).orderBy(pandleDashboard.month),
    db.select({ job: runs.job, finished: sql<number>`max(${runs.finished})` }).from(runs).where(eq(runs.status, 'success')).groupBy(runs.job)
  ])

  return {
    clients: clientRows as Client[], contacts: contactRows, products: productRows, projects: projectRows as Project[],
    lists: listRows, cards: cardRows, months, syncs: Object.fromEntries(syncs.map(row => [row.job, row.finished])), incorporation
  }
}

