import { getQuery } from 'h3'
import { pandleDashboard } from '../../../shared/db/schema'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { refresh } from '../../lib/jobs'

/** Refresh the monthly Pandle figures. `?force=true` refreshes every month, not just the recent ones. */
export default defineEventHandler(async event => {
  const env = bindings(event)
  await refresh(env, 'sync:monthly-stats', getQuery(event).force === 'true')

  return { months: await useDb(env).select().from(pandleDashboard).orderBy(pandleDashboard.month) }
})
