import { clients } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { body, numericId, unwrap } from '../../lib/http'
import { updateCustomer } from '../../lib/pandle/actions'
import { publish } from '../../lib/realtime'
import { toClient, updateRecord } from '../../lib/records'
import { clientUpdate } from '../../lib/validation'

const pandleFields = ['business_name', 'billing_email', 'address_line_1', 'address_line_2', 'address_line_3', 'address_town', 'address_county', 'address_postcode', 'address_country']

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, clientUpdate)
  const result = await updateRecord(useDb(env), clients, numericId(event), version, changes)
  const row = unwrap(result, 'Client')
  const client = toClient(row)
  await publish(env, { type: 'client.upserted', data: client })
  // Keep the Pandle customer in step. The local change is already saved, so a failure is a warning, not an error.
  let warning: string | undefined
  if (row.pandle_id && pandleFields.some(field => field in changes)) {
    await updateCustomer(env, row).catch(() => { warning = 'Saved, but Pandle could not be updated' })
  }

  return { row: client, warning }
})
