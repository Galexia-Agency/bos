import { asc, eq } from 'drizzle-orm'
import { pandleTransactions } from '../../../../shared/db/schema'
import { useDb } from '../../../lib/db'
import { bindings } from '../../../lib/env'
import { numericId } from '../../../lib/http'

/** The ledger behind a project's income and expense totals. Loaded when the accounts popup opens. */
export default defineEventHandler(async event => {
  const t = pandleTransactions
  const rows = await useDb(bindings(event))
    .select({ id: t.id, kind: t.kind, transaction_id: t.transaction_id, date: t.date, type: t.type, amount: t.amount })
    .from(t).where(eq(t.project_id, numericId(event))).orderBy(asc(t.date), asc(t.id))

  return { rows }
})
