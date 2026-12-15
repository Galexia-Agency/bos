import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { deleteList } from '../../lib/boards'
import { notFound, textId } from '../../lib/http'
import { publish } from '../../lib/realtime'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const list = await deleteList(useDb(env), textId(event))
  if (!list) throw notFound('List')
  await publish(env, { type: 'list.deleted', id: list.id, project_id: list.project_id })

  return { id: list.id }
})
