import { bindings } from '../../lib/env'
import { refresh } from '../../lib/jobs'

/** Refresh each project's Pandle ledger. Open tabs hear about it through a sync.finished event. */
export default defineEventHandler(async event => {
  await refresh(bindings(event), 'sync:project-profit-loss')

  return { ok: true }
})
