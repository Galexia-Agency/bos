import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { createCard } from '../../../lib/boards'
import { body, notFound, textId } from '../../../lib/http'
import { publish } from '../../../lib/realtime'
import { cardInsert } from '../../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const input = await body(event, cardInsert)
  const row = await createCard(useDb(env), textId(event), input)
  if (!row) throw notFound('List')
  await publish(env, { type: 'card.upserted', data: row })

  return { row }
})
