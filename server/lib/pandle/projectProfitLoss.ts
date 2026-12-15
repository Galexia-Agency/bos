import { Decimal } from 'decimal.js'
import { and, eq, isNotNull, ne, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { z } from 'zod'
import { pandleTransactions, projects } from '../../../shared/db/schema'
import type { Db } from '../db'
import { batches, timestamp } from '../helpers'
import { amount } from './monthlyStats'
import { PandleNotFound, type Pandle } from './signIn'

const transactions = z.object({ data: z.array(z.looseObject({
  attributes: z.looseObject({ 'total-amount': amount, type: z.string().min(1) })
})) })

export function calculate(response: unknown) {
  const { data } = transactions.parse(response)
  let total = new Decimal(0)
  for (const { attributes } of data) {
    total = attributes.type === 'BankPayment'
      ? total.minus(attributes['total-amount'])
      : total.plus(attributes['total-amount'])
  }

  return { total: total.toString(), json: JSON.stringify(data), items: data }
}

/** One row per Pandle transaction. Ids repeat or go missing rarely; those rows get a stable positional id. */
export function ledgerRows(projectId: number, kind: 'income' | 'expense', items: ReturnType<typeof calculate>['items']) {
  const seen = new Set<string>()

  return items.map((item, index) => {
    let transactionId = item.id == null ? '' : String(item.id)
    if (!transactionId || seen.has(transactionId)) transactionId = `${kind}-${index}`
    seen.add(transactionId)
    const attrs = item.attributes
    const date = typeof attrs.date === 'string' ? attrs.date : null

    return { project_id: projectId, kind, transaction_id: transactionId, date, type: attrs.type, amount: String(attrs['total-amount']), raw: JSON.stringify(item) }
  })
}

// D1 allows 100 bound values per statement and each row binds 8.
const ROWS_PER_INSERT = 12

export async function projectProfitLoss(db: Db, api: Pandle, progress: () => void) {
  const linked = await db.selectDistinct({ id: projects.pandle_id }).from(projects)
    .where(and(isNotNull(projects.pandle_id), ne(projects.pandle_id, ''), ne(projects.pandle_id, '0')))
  let missing = 0
  await batches(linked, 3, async ({ id }) => {
    const root = `/projects/${encodeURIComponent(id!)}`
    async function loadLedger() {
      const income = calculate(await api(`${root}/income_transactions`))
      const expenses = calculate(await api(`${root}/expense_transactions`))

      return { income, expenses }
    }
    const ledger = await loadLedger().catch((error: unknown) => {
      if (!(error instanceof PandleNotFound)) throw error
      missing++

      return null
    })
    // Pandle no longer knows this project: keep the last stored ledger rather than erase history.
    if (!ledger) return
    const { income, expenses } = ledger
    const owners = await db.select({ id: projects.id }).from(projects).where(eq(projects.pandle_id, id!))
    for (const { id: projectId } of owners) {
      const rows = [...ledgerRows(projectId, 'income', income.items), ...ledgerRows(projectId, 'expense', expenses.items)]
      const statements: BatchItem<'sqlite'>[] = [db.delete(pandleTransactions).where(eq(pandleTransactions.project_id, projectId))]
      for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) statements.push(db.insert(pandleTransactions).values(rows.slice(i, i + ROWS_PER_INSERT)))
      statements.push(db.update(projects).set({
        pandle_income: income.total, pandle_expenses: expenses.total, version: sql`${projects.version} + 1`, updated_at: timestamp()
      }).where(eq(projects.id, projectId)))
      await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
    }
    progress()
  })
  if (missing) console.warn({ event: 'pandle-project-not-found', skipped: missing })
}
