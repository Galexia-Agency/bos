import { calendarDate } from './dates'

export interface MonthTotals { month: string, sales: string, expenses: string }

/** Totals per accounting year (1 October to 30 September), starting from the incorporation date. */
export function buildYearlyAccounts(months: MonthTotals[], incorporationDate: string, today = new Date()) {
  const incorporation = calendarDate(incorporationDate)
  const incorporationYear = incorporation.getFullYear()
  const firstYear = incorporationYear - (incorporation.getMonth() < 8 ? 1 : 0)
  const accounts: Record<number, { revenue: number, expenses: number }> = {}

  function accountingYear(date: Date) {
    // The initial September weeks belong to the year ending the following September.
    if (incorporation.getMonth() === 8 && date.getFullYear() === incorporationYear && date.getMonth() === 8) return incorporationYear

    return date.getFullYear() - (date.getMonth() < 9 ? 1 : 0)
  }

  for (const month of months) {
    const year = accountingYear(calendarDate(month.month))
    accounts[year] ??= { revenue: 0, expenses: 0 }
    accounts[year].revenue += Number.parseFloat(month.sales)
    accounts[year].expenses += Number.parseFloat(month.expenses)
  }

  const currentYear = accountingYear(today)
  const formatDate = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

  return Object.keys(accounts).map(Number).sort((a, b) => a - b).map(year => {
    const start = year === firstYear ? incorporation : new Date(year, 9, 1)
    const end = new Date(year + 1, 8, 30)
    const { revenue, expenses } = accounts[year]!
    const netProfit = revenue - expenses

    return {
      label: `${formatDate(start)} – ${formatDate(end)}${year === currentYear ? ' (YTD)' : ''}`,
      revenue, expenses, netProfit, netProfitMargin: revenue === 0 ? 0 : (netProfit / revenue) * 100
    }
  })
}
