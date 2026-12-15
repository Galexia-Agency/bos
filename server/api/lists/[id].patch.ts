import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { updateList } from '../../lib/boards'
import { body, textId, unwrap } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { listUpdate } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, listUpdate)
  const { result, cards } = await updateList(useDb(env), textId(event), version, changes)
  const row = unwrap(result, 'List')
  await publish(env, { type: 'list.upserted', data: row }, ...cards.map(data => ({ type: 'card.upserted', data }) as const))

  return { row, cards }
})
