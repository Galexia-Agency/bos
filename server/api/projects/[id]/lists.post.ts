import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { createList } from '../../../lib/boards'
import { body, notFound, numericId } from '../../../lib/http'
import { publish } from '../../../lib/realtime'
import { listInsert } from '../../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const row = await createList(useDb(env), numericId(event), await body(event, listInsert))
  if (!row) throw notFound('Project')
  await publish(env, { type: 'list.upserted', data: row })

  return { row }
})
