// The only writes BOS makes to Pandle: create a customer, update a customer, create a project.
// The browser never sees Pandle credentials and cannot ask for any other Pandle call.
import { createError } from 'h3'
import { z } from 'zod'
import { safeURL } from '../../../shared/slug'
import type { clients, projects } from '../../../shared/db/schema'
import type { Bindings } from '../env'
import { pandleWrite } from './signIn'

type ClientRow = typeof clients.$inferSelect
type ProjectRow = typeof projects.$inferSelect

const created = z.object({ data: z.object({ id: z.union([z.string(), z.number()]) }) })
const NOMINAL_ACCOUNT_ID = 2166632

const required = [
  ['billing_email', 'Billing Email'], ['address_line_1', 'Address Line 1'], ['address_town', 'Town / City'],
  ['address_county', 'County'], ['address_postcode', 'Postcode'], ['address_country', 'Country']
] as const

function address(client: ClientRow) {
  return {
    address_line_1: client.address_line_1, address_line_2: client.address_line_2, address_line_3: client.address_line_3,
    county: client.address_county, country: client.address_country, postcode: client.address_postcode, town_city: client.address_town
  }
}

/** Creates the customer and returns its Pandle id. The caller stores it on the client. */
export async function createCustomer(env: Bindings, client: ClientRow) {
  if (client.pandle_id) throw createError({ statusCode: 409, statusMessage: 'This client is already in Pandle' })
  const missing = required.filter(([key]) => !client[key]?.trim()).map(([, label]) => label)
  if (missing.length) throw createError({ statusCode: 422, statusMessage: `This client needs ${missing.join(', ')} before it can be added to Pandle` })
  const response = created.parse(await pandleWrite(env, 'POST', '/customers', {
    customer: {
      address_attributes: address(client), nominal_account_id: NOMINAL_ACCOUNT_ID, business_name: client.business_name,
      name: client.business_name, customer_ref: safeURL(client.business_shortname), credit_limit: 0, currency_id: '1',
      days_until_payment_due: 30, country: client.address_country, email: client.billing_email!.toLowerCase()
    }
  }))

  return String(response.data.id)
}

export async function updateCustomer(env: Bindings, client: ClientRow) {
  if (!client.pandle_id) return
  await pandleWrite(env, 'PATCH', `/customers/${encodeURIComponent(client.pandle_id)}`, {
    customer: { address_attributes: address(client), business_name: client.business_name, name: client.business_name, email: client.billing_email }
  })
}

export async function createProject(env: Bindings, client: ClientRow, project: ProjectRow, now = new Date()) {
  if (project.pandle_id) throw createError({ statusCode: 409, statusMessage: 'This project is already in Pandle' })
  if (!client.pandle_id) throw createError({ statusCode: 422, statusMessage: 'Add the client to Pandle first' })
  const response = created.parse(await pandleWrite(env, 'POST', '/projects', {
    project: {
      name: `${client.business_shortname}-${safeURL(project.name)}`, status: 'Open',
      date_started: `${now.getUTCDate()}/${now.getUTCMonth() + 1}/${now.getUTCFullYear()}`
    }
  }))

  return String(response.data.id)
}
