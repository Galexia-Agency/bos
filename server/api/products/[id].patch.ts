import { products } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { body, numericId, unwrap } from '../../lib/http'
import { publish } from '../../lib/realtime'
import { updateRecord } from '../../lib/records'
import { productUpdate } from '../../lib/validation'

export default defineEventHandler(async event => {
  const env = bindings(event)
  const { version, ...changes } = await body(event, productUpdate)
  const row = unwrap(await updateRecord(useDb(env), products, numericId(event), version, changes), 'Product')
  await publish(env, { type: 'product.upserted', data: row })

  return { row }
})
