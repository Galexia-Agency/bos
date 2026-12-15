import { z } from 'zod'
import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { moveCard } from '../../../lib/boards'
import { body, notFound, textId } from '../../../lib/http'
import { publish } from '../../../lib/realtime'

const move = z.object({ listId: z.string().min(1), previousId: z.string().min(1).nullable() })

/** Put the card in `listId` directly after `previousId`, or first when null. */
export default defineEventHandler(async event => {
  const env = bindings(event)
  const { listId, previousId } = await body(event, move)
  const result = await moveCard(useDb(env), textId(event), listId, previousId)
  if (result.status !== 'ok') throw notFound(result.status === 'missing' ? 'Card' : 'List')
  await publish(env, { type: 'card.upserted', data: result.row })

  return { row: result.row }
})
