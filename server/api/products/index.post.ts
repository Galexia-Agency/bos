import { products } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { body } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { createRecord } from '../../lib/records'
import { productInsert } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const row = await createRecord(useDb(env), products, await body(event, productInsert))
  await publish(env, { type: 'product.upserted', data: row })

  return { row }
})
