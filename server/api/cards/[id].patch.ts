import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { updateCard } from '../../lib/boards'
import { body, textId, unwrap } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { cardUpdate } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, cardUpdate)
  const row = unwrap(await updateCard(useDb(env), textId(event), version, changes), 'Card')
  await publish(env, { type: 'card.upserted', data: row })

  return { row }
})
