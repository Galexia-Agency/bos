const DAY = 1000 * 60 * 60 * 24
const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function daysRemaining(due: number, now = Date.now()) {
  const days = Math.round((now - due + 1) * -1 / DAY)
  if (days > 0) return `${days + 1} days left`
  if (days === -1) return 'Due today'
  if (days === 0) return '1 day left'

  return `${Math.abs(days)} days overdue`
}

export function diffDays(start: string, end?: string | null, now = Date.now()) {
  const gap = Math.abs(new Date(start).getTime() - (end ? new Date(end).getTime() : now))

  return Math.ceil(gap / DAY)
}

export const humanReadableDate = (date: string) => new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

/** What a card's due date looks like on the board. A due date is a calendar day, read as UTC midnight. */
export function dueParts(due: string | null) {
  if (!due) return null
  const date = new Date(`${due.slice(0, 10)}T00:00:00Z`)

  return { unix: date.getTime(), day: dayNames[date.getUTCDay()]!, dayNo: date.getUTCDate(), month: monthNames[date.getUTCMonth()]! }
}

/** Pandle writes dates as YYYY/MM/DD. Read both separators without a timezone shift. */
export function calendarDate(value: string) {
  const parts = String(value).match(/^(\d{4})[-/](\d{2})[-/](\d{2})/)

  return parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])) : new Date(value)
}
