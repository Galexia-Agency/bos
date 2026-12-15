import { projects } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { body, numericId, unwrap } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { toProject, updateRecord } from '../../lib/records'
import { projectUpdate } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, projectUpdate)
  const row = unwrap(await updateRecord(useDb(env), projects, numericId(event), version, changes), 'Project', toProject)
  await publish(env, { type: 'project.upserted', data: row })

  return { row }
})
