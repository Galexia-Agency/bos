import { integer, text, sqliteTable, index, primaryKey, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { CONTACT_TITLES, PHP_VERSIONS, PRODUCT_TYPES, PROJECT_STATUSES, TRANSACTION_KINDS } from '../models/options'

// This file is the single source of truth. Row types, validation and form field maps are all derived from it.
// The frontend must only ever `import type` from here so no Drizzle code reaches the browser.
const id = () => integer('id').primaryKey({ autoIncrement: true })
const timestamps = () => ({ created_at: text(), updated_at: text() })
// Optimistic-lock counter. Every write increments it and a write based on a stale version is rejected.
const version = () => integer().notNull().default(1)

export const clients = sqliteTable('clients', {
  id: id(), business_name: text().notNull(), business_shortname: text().notNull().unique(), about: text(), address: text(),
  address_line_1: text(), address_line_2: text(), address_line_3: text(), address_town: text(),
  address_county: text(), address_postcode: text(), address_country: text(), source: text(),
  pandle_id: text(), billing_email: text(), version: version(), ...timestamps()
})

export const contacts = sqliteTable('contacts', {
  id: id(), client_id: integer().notNull(), f_name: text().notNull(), l_name: text(),
  tel: text(), email: text().notNull(), role: text(), facebook: text(), google_contact_id: text(),
  title: text({ enum: CONTACT_TITLES }), version: version(), ...timestamps()
}, table => [index('contacts_client').on(table.client_id)])

export const projects = sqliteTable('projects', {
  id: id(), client_id: integer().notNull().references(() => clients.id), name: text().notNull(),
  status: text({ enum: PROJECT_STATUSES }).notNull(),
  hosting: text(), php: text({ enum: PHP_VERSIONS }), github_url: text(), drive_url: text(), project_url: text(),
  project_login_url: text(), pandle_id: text(), completion_amount: text(), bb_revenue: text(),
  bb_expenses: text(), viewer: text(), contributor: text(), admin: text().notNull().default(''), enquiry_date: text(),
  start_date: text(), ongoing: integer().notNull().default(0), completion_date: text(), lists: text().default('[]'),
  pandle_income_transactions: text(), pandle_expenses_transactions: text(),
  pandle_income: text(), pandle_expenses: text(), version: version(), ...timestamps()
}, table => [index('projects_client').on(table.client_id), index('projects_pandle').on(table.pandle_id)])

export const domains = sqliteTable('domains', {
  id: id(), project_id: integer().notNull().references(() => projects.id), location: text().notNull(),
  url: text().notNull(), renewal_date: text(), zone_id: text(), pandle_id: text(), ...timestamps()
}, table => [index('domains_project').on(table.project_id)])

export const products = sqliteTable('products', {
  id: id(), name: text().notNull(), type: text({ enum: PRODUCT_TYPES }).notNull(), price: text().notNull(),
  version: version(), created_at: text().notNull(), updated_at: text().notNull()
})

export const pandleDashboard = sqliteTable('pandleDashboard', {
  month: text().primaryKey(), sales: text().notNull(), expenses: text().notNull(),
  profit_loss: text().notNull(), cash_flow: text().notNull(), updated_at: text().notNull()
})

// `position` is a fractional-index string, so moving a list or card rewrites only that row.
export const lists = sqliteTable('lists', {
  id: text().primaryKey(), project_id: integer().notNull().references(() => projects.id),
  title: text().notNull(), archived: integer().notNull().default(0), position: text().notNull(),
  version: version(), created_at: text().notNull(), updated_at: text().notNull()
}, table => [index('lists_project').on(table.project_id)])

export const cards = sqliteTable('cards', {
  id: text().primaryKey(), list_id: text().notNull().references(() => lists.id),
  title: text().notNull(), description: text(), due_date: text(), archived: integer().notNull().default(0),
  position: text().notNull(), version: version(), created_at: text().notNull(), updated_at: text().notNull()
}, table => [index('cards_list').on(table.list_id), index('cards_due').on(table.due_date)])

// One row per Pandle transaction. `raw` keeps the full upstream record so nothing is lost.
export const pandleTransactions = sqliteTable('pandle_transactions', {
  id: id(), project_id: integer().notNull().references(() => projects.id),
  kind: text({ enum: TRANSACTION_KINDS }).notNull(), transaction_id: text().notNull(), date: text(),
  type: text().notNull(), amount: text().notNull(), raw: text().notNull()
}, table => [
  uniqueIndex('pandle_transactions_unique').on(table.project_id, table.kind, table.transaction_id),
  index('pandle_transactions_project').on(table.project_id)
])

// Images hosted on Cloudflare Images. `last_referenced_at` drives the nightly cleanup of unused uploads.
export const images = sqliteTable('images', {
  id: text().primaryKey(), source_url: text(), created_at: text().notNull(), last_referenced_at: text()
})

export const chunks = sqliteTable('project_chunks', {
  token: text().notNull(), part: integer().notNull(), data: text().notNull()
}, table => [primaryKey({ columns: [table.token, table.part] })])

export const runs = sqliteTable('job_runs', {
  id: text().primaryKey(), job: text().notNull(), started: integer().notNull(),
  finished: integer(), processed: integer().notNull().default(0),
  status: text().notNull().notNull()
})

export const locks = sqliteTable('locks', {
  job: text().primaryKey(), owner: text().notNull(), expires: integer().notNull()
})

export const contactOps = sqliteTable('contact_operations', {
  key: text().primaryKey(), resource: text(), contact_id: integer(), started: integer().notNull()
})
