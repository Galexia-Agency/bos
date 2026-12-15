import { sortText } from '~/utils/format'

interface Column<T> {
  value: (row: T) => string | number
  /** Text sorts A to Z first; numbers sort high to low first. */
  text?: boolean
}

/** Click a heading to sort by it, click again to reverse. */
export function useSortable<T>(rows: MaybeRefOrGetter<T[]>, columns: Record<string, Column<T>>) {
  const key = ref('')
  const ascending = ref(true)

  function toggle(name: string) {
    if (key.value === name) {
      ascending.value = !ascending.value
    } else {
      key.value = name
      ascending.value = columns[name]?.text ?? false
    }
  }

  const sorted = computed(() => {
    const list = [...toValue(rows)]
    const column = columns[key.value]
    if (!column) return list
    const direction = ascending.value ? 1 : -1

    return list.sort((a, b) => {
      const left = column.value(a)
      const right = column.value(b)
      const order = typeof left === 'string' && typeof right === 'string' ? sortText(left, right) : Number(left) - Number(right)

      return order * direction
    })
  })

  return { sorted, toggle, key, ascending }
}
