/** A decimal held as text (or a number) as a number. Blank and junk are zero. */
export function num(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return 0
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value)

  return Number.isFinite(parsed) ? parsed : 0
}

/** 1234.5 -> "1,234.50" */
export const grouped = (value: number) => value.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** 1234.5 -> "£1,234.50", -3 -> "-£3.00" */
export const pounds = (value: number, separators = true) => {
  const text = separators ? grouped(Math.abs(value)) : Math.abs(value).toFixed(2)

  return value < 0 ? `-£${text}` : `£${text}`
}

export const sortText = (a: string, b: string) => {
  const left = a.toUpperCase()
  const right = b.toUpperCase()

  return left < right ? -1 : left > right ? 1 : 0
}
