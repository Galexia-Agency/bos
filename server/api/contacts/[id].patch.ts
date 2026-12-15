import { useDb } from '../../lib/db'
import { updateContact } from '../../lib/contacts'
import { bindings } from '../../lib/env'
import { body, numericId, unwrap } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { contactUpdate } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, contactUpdate)
  const row = unwrap(await updateContact(useDb(env), env, numericId(event), version, changes), 'Contact')
  await publish(env, { type: 'contact.upserted', data: row })

  return { row }
})
