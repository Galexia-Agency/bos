import { num } from './format'

export interface LedgerRow {
  kind: 'income' | 'expense'
  date: string | null
  type: string
  amount: string
}

export interface LedgerMonth {
  month: string
  income: number
  expenses: number
  net: number
}

/** Pandle counts a bank payment against the ledger it belongs to, so it subtracts. Expenses are shown as positive amounts. */
export function monthlyLedger(rows: LedgerRow[]): LedgerMonth[] {
  const months = new Map<string, { income: number, expenses: number }>()
  for (const row of rows) {
    const match = row.date?.match(/^(\d{4})[-/](\d{2})/)
    if (!match) continue
    const key = `${match[1]}-${match[2]}`
    const month = months.get(key) ?? { income: 0, expenses: 0 }
    const signed = row.type === 'BankPayment' ? -num(row.amount) : num(row.amount)
    month[row.kind === 'income' ? 'income' : 'expenses'] += signed
    months.set(key, month)
  }

  return [...months.entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([month, { income, expenses }]) => ({
    month, income, expenses: Math.abs(expenses), net: income - Math.abs(expenses)
  }))
}
