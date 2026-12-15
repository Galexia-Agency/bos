// Labels and input types for every editable field. These are the only things the Drizzle schema cannot supply.
// Each map must list every column of its table, so adding or renaming a column fails the build until it is handled.
import type { cards, clients, contacts, lists, products, projects } from '../db/schema'
import { CONTACT_TITLES, PHP_VERSIONS, PRODUCT_TYPES, PROJECT_STATUSES } from './options'

export type InputType = 'text' | 'textarea' | 'email' | 'tel' | 'url' | 'date' | 'select' | 'currency' | 'checkbox' | 'editor'

export interface Field {
  label: string
  input: InputType
  options?: readonly string[]
  required?: boolean
  help?: string
  noSpaces?: boolean
  /** Not shown in forms or conflict prompts. */
  hidden?: boolean
}

type Columns<T extends { _: { columns: unknown } }> = keyof T['_']['columns']
const hidden: Field = { label: '', input: 'text', hidden: true }
const text = (label: string, extra: Partial<Field> = {}): Field => ({ label, input: 'text', ...extra })

export const clientFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden, pandle_id: hidden,
  // Replaced by the address_* columns. Dropped by the cleanup migration.
  address: hidden,
  business_name: text('Business Name', { required: true }),
  business_shortname: text('Business Shortname', { required: true }),
  about: { label: 'About The Business', input: 'textarea' },
  billing_email: { label: 'Billing Email', input: 'email' },
  address_line_1: text('Address Line 1'), address_line_2: text('Address Line 2'), address_line_3: text('Address Line 3'),
  address_town: text('Town / City'), address_county: text('County'), address_postcode: text('Postcode'),
  address_country: text('Country'), source: text('Source')
} satisfies Record<Columns<typeof clients>, Field>

export const contactFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden, client_id: hidden, google_contact_id: hidden,
  title: { label: 'Gender', input: 'select', options: CONTACT_TITLES },
  f_name: text('First Name', { required: true }), l_name: text('Last Name'),
  tel: { label: 'Telephone', input: 'tel', noSpaces: true },
  // May hold several addresses separated by commas, so it is not a single-email input.
  email: { label: 'Email', input: 'text', required: true, noSpaces: true },
  role: text('Role'), facebook: { label: 'Facebook Profile Link', input: 'url' }
} satisfies Record<Columns<typeof contacts>, Field>

export const projectFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden, client_id: hidden, pandle_id: hidden,
  // Board and Pandle data live in their own tables. The columns below are legacy until the cleanup migration.
  lists: hidden, pandle_income_transactions: hidden, pandle_expenses_transactions: hidden,
  pandle_income: hidden, pandle_expenses: hidden, viewer: hidden, contributor: hidden, admin: hidden,
  name: text('Name', { required: true }),
  status: { label: 'Status', input: 'select', options: PROJECT_STATUSES, required: true },
  project_url: { label: 'Project URL', input: 'url' },
  project_login_url: { label: 'Project Login URL', input: 'url' },
  hosting: text('Hosting'),
  php: { label: 'PHP Version', input: 'select', options: PHP_VERSIONS },
  github_url: { label: 'GitHub Link', input: 'url' },
  drive_url: { label: 'Google Drive Link', input: 'url' },
  completion_amount: { label: 'Completion Total', input: 'currency' },
  bb_revenue: { label: 'Before Business Revenue', input: 'currency' },
  bb_expenses: { label: 'Before Business Expenses', input: 'currency' },
  enquiry_date: { label: 'Date of Enquiry', input: 'date' },
  start_date: { label: 'Date of Project Start', input: 'date' },
  // The form shows "Is" or "Was" depending on the start date. See projectOngoingLabel.
  ongoing: { label: 'Is/Was this an ongoing project?', input: 'checkbox' },
  completion_date: { label: 'Date of Project Completion', input: 'date' }
} satisfies Record<Columns<typeof projects>, Field>

export const productFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden,
  name: text('Name', { required: true }),
  type: { label: 'Type', input: 'select', options: PRODUCT_TYPES, required: true },
  price: { label: 'Price', input: 'currency', required: true }
} satisfies Record<Columns<typeof products>, Field>

export const listFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden, project_id: hidden, position: hidden,
  title: text('List Title', { required: true }),
  archived: { label: 'List Archived State', input: 'checkbox' }
} satisfies Record<Columns<typeof lists>, Field>

export const cardFields = {
  id: hidden, version: hidden, created_at: hidden, updated_at: hidden, list_id: hidden, position: hidden,
  title: text('Card Title', { required: true }),
  description: { label: 'Card Description', input: 'editor' },
  due_date: { label: 'Card Due Date', input: 'date' },
  archived: { label: 'Card Archived State', input: 'checkbox' }
} satisfies Record<Columns<typeof cards>, Field>

export function projectOngoingLabel(startDate: string | null | undefined, now = new Date()) {
  return `${startDate && new Date(startDate) > now ? 'Is' : 'Was'} this an ongoing project?`
}
