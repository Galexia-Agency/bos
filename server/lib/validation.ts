// Request validation is generated from the Drizzle schema, then tightened where a column type is not enough.
import { createInsertSchema } from 'drizzle-zod'
import { z } from 'zod'
import { cards, clients, contacts, lists, products, projects } from '../../shared/db/schema'

const generated = { id: true, version: true, created_at: true, updated_at: true } as const
const blankToNull = (schema: z.ZodType) => z.preprocess(value => value === '' ? null : value, schema.nullable())
const money = z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d+)?$/, 'Enter an amount like 12.50')]).transform(String)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
const email = z.string().trim().toLowerCase().pipe(z.email())
const url = z.string().trim().pipe(z.url())

/** Every update names the row and the version the change was based on. Only the changed fields are sent. */
function updateOf<Shape extends z.ZodRawShape, Id extends z.ZodType>(schema: z.ZodObject<Shape>, id: Id) {
  return schema.partial().extend({ id, version: z.number().int().positive() })
}

const id = z.number().int().positive()
const textId = z.string().min(1)

export const clientInsert = createInsertSchema(clients, {
  business_name: s => s.trim().min(1),
  business_shortname: s => s.trim().min(1).transform(value => value.toLowerCase().replaceAll(' ', '-')),
  billing_email: () => blankToNull(email)
}).omit(generated)
export const clientUpdate = updateOf(clientInsert, id)

export const contactInsert = createInsertSchema(contacts, {
  f_name: s => s.trim().min(1),
  email: () => email,
  facebook: () => blankToNull(url)
}).omit(generated)
export const contactUpdate = updateOf(contactInsert, id)

export const projectInsert = createInsertSchema(projects, {
  name: s => s.trim().min(1),
  php: s => blankToNull(s),
  project_url: () => blankToNull(url), project_login_url: () => blankToNull(url),
  github_url: () => blankToNull(url), drive_url: () => blankToNull(url),
  completion_amount: () => blankToNull(money), bb_revenue: () => blankToNull(money), bb_expenses: () => blankToNull(money),
  enquiry_date: () => blankToNull(date), start_date: () => blankToNull(date), completion_date: () => blankToNull(date),
  ongoing: () => z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Number)
}).omit({
  ...generated, lists: true, pandle_income_transactions: true, pandle_expenses_transactions: true,
  pandle_income: true, pandle_expenses: true, pandle_id: true, viewer: true, contributor: true, admin: true
})
export const projectUpdate = updateOf(projectInsert, id)

export const productInsert = createInsertSchema(products, {
  name: s => s.trim().min(1),
  price: () => money.refine(value => Number(value) >= 0, 'Price cannot be negative').transform(value => Number(value).toFixed(2))
}).omit(generated)
export const productUpdate = updateOf(productInsert, id)

export const listInsert = createInsertSchema(lists, { title: s => s.trim().min(1) }).omit({ ...generated, position: true })
export const listUpdate = updateOf(listInsert, textId)

export const cardInsert = createInsertSchema(cards, {
  title: s => s.trim().min(1),
  due_date: () => blankToNull(date),
  // Images are uploaded first and referenced by URL, never embedded.
  description: () => z.string().nullable().refine(value => !value || !/src=["']data:/i.test(value), 'Embedded images are not allowed')
}).omit({ ...generated, position: true })
export const cardUpdate = updateOf(cardInsert, textId)
