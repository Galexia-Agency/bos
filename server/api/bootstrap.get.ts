import { bootstrap } from '../lib/bootstrap'
import { useDb } from '../lib/db'
import { bindings } from '../lib/env'

export default defineEventHandler(event => bootstrap(useDb(bindings(event))))
