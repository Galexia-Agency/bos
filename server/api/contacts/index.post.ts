import { useDb } from '../../lib/db'
import { createContact } from '../../lib/contacts'
import { bindings } from '../../lib/env'
import { body } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { contactInsert } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const row = await createContact(useDb(env), env, await body(event, contactInsert))
  await publish(env, { type: 'contact.upserted', data: row })

  return { row }
})
