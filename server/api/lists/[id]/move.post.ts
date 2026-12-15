import { z } from 'zod'
import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { moveList } from '../../../lib/boards'
import { body, notFound, textId } from '../../../lib/http'
import { publish } from '../../../lib/realtime'

const move = z.object({ previousId: z.string().min(1).nullable() })

/** Put the list directly after `previousId`, or first when null. The server works out the position. */
export default defineEventHandler(async event => {
  const env = bindings(event)
  const row = await moveList(useDb(env), textId(event), (await body(event, move)).previousId)
  if (!row) throw notFound('List')
  await publish(env, { type: 'list.upserted', data: row })

  return { row }
})
