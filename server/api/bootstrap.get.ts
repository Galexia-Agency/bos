import { bootstrap } from '../lib/bootstrap'
import { useDb } from '../lib/db'
import { bindings } from '../lib/env'

export default defineEventHandler(event => {
  const env = bindings(event)

  return bootstrap(useDb(env), env.PANDLE_COMPANY_INCORPORATION)
})
