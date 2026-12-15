import { clients, projects } from '../../../../shared/db/schema'
import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { notFound, numericId, unwrap } from '../../../lib/http'
import { createProject } from '../../../lib/pandle/actions'
import { publish } from '../../../lib/realtime'
import { findRecord, toProject, updateRecord } from '../../../lib/records'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const db = useDb(env)
  const id = numericId(event)
  const project = await findRecord(db, projects, id)
  if (!project) throw notFound('Project')
  const client = await findRecord(db, clients, project.client_id)
  if (!client) throw notFound('Client')
  const pandleId = await createProject(env, client, project)
  let result = await updateRecord(db, projects, id, project.version, { pandle_id: pandleId })
  if (result.status === 'conflict') result = await updateRecord(db, projects, id, result.row.version, { pandle_id: pandleId })
  const row = unwrap(result, 'Project', toProject)
  await publish(env, { type: 'project.upserted', data: row })

  return { row }
})
