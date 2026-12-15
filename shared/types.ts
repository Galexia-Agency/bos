// Every row type is derived from the Drizzle schema. Never write these by hand.
import type { cards, clients, contacts, images, lists, pandleDashboard, pandleTransactions, products, projects } from './db/schema'

export type Client = typeof clients.$inferSelect
export type NewClient = typeof clients.$inferInsert
export type Contact = typeof contacts.$inferSelect
export type NewContact = typeof contacts.$inferInsert
export type Project = typeof projects.$inferSelect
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
