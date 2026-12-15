import { clients } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { body, conflict, isUniqueViolation } from '../../lib/http'
import { createRecord, toClient } from '../../lib/records'
import { publish } from '../../lib/realtime'
import { clientInsert } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const input = await body(event, clientInsert)
  const row = await createRecord(useDb(env), clients, input).catch((error: unknown) => {
    if (isUniqueViolation(error)) throw conflict({ business_shortname: input.business_shortname })
    throw error
  })
  const client = toClient(row)
  await publish(env, { type: 'client.upserted', data: client })

  return { row: client }
})
