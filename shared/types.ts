// Every row type is derived from the Drizzle schema. Never write these by hand.
import type { cards, clients, contacts, images, lists, pandleDashboard, pandleTransactions, products, projects } from './db/schema'

/** Columns that only exist until the cleanup migration. They never leave the server. */
export type LegacyClientColumns = 'address'
export type LegacyProjectColumns = 'lists' | 'pandle_income_transactions' | 'pandle_expenses_transactions' | 'viewer' | 'contributor' | 'admin'

export type Client = Omit<typeof clients.$inferSelect, LegacyClientColumns>
export type NewClient = typeof clients.$inferInsert
export type Contact = typeof contacts.$inferSelect
export type NewContact = typeof contacts.$inferInsert
export type Project = Omit<typeof projects.$inferSelect, LegacyProjectColumns>
export type NewProject = typeof projects.$inferInsert
export type Product = typeof products.$inferSelect
export type NewProduct = typeof products.$inferInsert
export type List = typeof lists.$inferSelect
export type NewList = typeof lists.$inferInsert
export type Card = typeof cards.$inferSelect
export type NewCard = typeof cards.$inferInsert
export type PandleTransaction = typeof pandleTransactions.$inferSelect
export type PandleMonth = typeof pandleDashboard.$inferSelect
export type HostedImage = typeof images.$inferSelect

/** The whole app in one response, from GET /api/bootstrap. */
export interface Bootstrap {
  clients: Client[]
  contacts: Contact[]
  products: Product[]
  projects: Project[]
  lists: List[]
  cards: Card[]
  months: PandleMonth[]
  /** When each Pandle job last succeeded, as a Unix time in milliseconds. */
  syncs: Record<string, number>
  /** The company's incorporation date, from which the accounting years run. */
  incorporation: string
}
