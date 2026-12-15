import { clients } from '../../../../shared/db/schema'
import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { notFound, numericId, unwrap } from '../../../lib/http'
import { createCustomer } from '../../../lib/pandle/actions'
import { publish } from '../../../lib/realtime'
import { findRecord, toClient, updateRecord } from '../../../lib/records'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const db = useDb(env)
  const id = numericId(event)
  const client = await findRecord(db, clients, id)
  if (!client) throw notFound('Client')
  const pandleId = await createCustomer(env, client)
  // Only pandle_id changes, so if someone edited the client meanwhile it is safe to retry once on the newer version.
  let result = await updateRecord(db, clients, id, client.version, { pandle_id: pandleId })
  if (result.status === 'conflict') result = await updateRecord(db, clients, id, result.row.version, { pandle_id: pandleId })
  const row = toClient(unwrap(result, 'Client'))
  await publish(env, { type: 'client.upserted', data: row })

  return { row }
})
