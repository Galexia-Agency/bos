// Request validation is generated from the Drizzle schema, then tightened where a column type is not enough.
import { createInsertSchema } from 'drizzle-zod'
import { z } from 'zod'
import { cards, clients, contacts, lists, products, projects } from '../../shared/db/schema'

const generated = { id: true, version: true, created_at: true, updated_at: true } as const
const blankToNull = <S extends z.ZodType>(schema: S) => z.preprocess(value => value === '' ? null : value, schema.nullable()).optional()
// Money is always stored to two decimals, so an unchanged value compares equal when the form sends it back.
const money = z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d+)?$/, 'Enter an amount like 12.50')]).transform(value => Number(value).toFixed(2))
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
const email = z.string().trim().toLowerCase().pipe(z.email())
// A contact may have several addresses, separated by commas. Google Contacts stores each one.
const emails = z.string().trim().toLowerCase().min(1).refine(value => value.split(',').every(part => z.email().safeParse(part.trim()).success), 'Enter one or more email addresses')
const url = z.string().trim().pipe(z.url())

/** An update names the version it was based on and carries only the changed fields. The row id comes from the URL. */
function updateOf<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>) {
  return schema.partial().extend({ version: z.number().int().positive() })
}

const flag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Number)

export const clientInsert = createInsertSchema(clients, {
  business_name: s => s.trim().min(1),
  business_shortname: s => s.trim().min(1).transform(value => value.toLowerCase().replaceAll(' ', '-')),
  billing_email: () => blankToNull(email)
}).omit(generated)
export const clientUpdate = updateOf(clientInsert)

export const contactInsert = createInsertSchema(contacts, {
  f_name: s => s.trim().min(1),
  email: () => emails,
  facebook: () => blankToNull(url)
}).omit(generated)
export const contactUpdate = updateOf(contactInsert.omit({ client_id: true }))

export const projectInsert = createInsertSchema(projects, {
  name: s => s.trim().min(1),
  php: s => blankToNull(s),
  project_url: () => blankToNull(url), project_login_url: () => blankToNull(url),
  github_url: () => blankToNull(url), drive_url: () => blankToNull(url),
  completion_amount: () => blankToNull(money), bb_revenue: () => blankToNull(money), bb_expenses: () => blankToNull(money),
  enquiry_date: () => blankToNull(date), start_date: () => blankToNull(date), completion_date: () => blankToNull(date),
  ongoing: () => flag
}).omit({
  ...generated, lists: true, pandle_income_transactions: true, pandle_expenses_transactions: true,
  pandle_income: true, pandle_expenses: true, pandle_id: true, viewer: true, contributor: true, admin: true
})
export const projectUpdate = updateOf(projectInsert.omit({ client_id: true }))

export const productInsert = createInsertSchema(products, {
  name: s => s.trim().min(1),
  price: () => money.refine(value => Number(value) >= 0, 'Price cannot be negative')
}).omit(generated)
export const productUpdate = updateOf(productInsert)

export const listInsert = createInsertSchema(lists, { title: s => s.trim().min(1), archived: () => flag }).omit({ ...generated, position: true, project_id: true })
export const listUpdate = updateOf(listInsert)

export const cardInsert = createInsertSchema(cards, {
  title: s => s.trim().min(1),
  due_date: () => blankToNull(date),
  archived: () => flag,
  // Images are uploaded first and referenced by URL, never embedded.
  description: () => z.string().nullable().refine(value => !value || !/src=["']data:/i.test(value), 'Embedded images are not allowed')
}).omit({ ...generated, position: true, list_id: true })
export const cardUpdate = updateOf(cardInsert)
