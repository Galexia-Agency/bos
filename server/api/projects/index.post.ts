import { clients, projects } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { createError } from 'h3'
import { body } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { createRecord, findRecord, toProject } from '../../lib/records'
import { projectInsert } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const db = useDb(env)
  const input = await body(event, projectInsert)
  if (!await findRecord(db, clients, input.client_id)) throw createError({ statusCode: 400, statusMessage: 'Unknown client' })
  const row = toProject(await createRecord(db, projects, input))
  await publish(env, { type: 'project.upserted', data: row })

  return { row }
})
