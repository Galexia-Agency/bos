import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { deleteCard } from '../../lib/boards'
import { notFound, textId } from '../../lib/http'
import { publish } from '../../lib/realtime'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const card = await deleteCard(useDb(env), textId(event))
  if (!card) throw notFound('Card')
  await publish(env, { type: 'card.deleted', id: card.id, list_id: card.list_id })

  return { id: card.id }
})
