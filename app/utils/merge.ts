// Concurrent edits. A change is sent with the version it was based on. If the row has moved on, the fields
// that nobody else touched merge silently, and only a field changed by both sides needs a person to choose.

/** null, undefined and '' are the same "empty". Booleans and 0/1 are the same flag. Numbers compare as their text. */
export function normal(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'boolean') return value ? '1' : '0'

  return String(value)
}

export const same = (a: unknown, b: unknown) => normal(a) === normal(b)

/** The fields of `edited` that differ from `base`. */
export function changesBetween<T extends object>(base: T, edited: Partial<T>, keys: readonly string[]) {
  const changes: Record<string, unknown> = {}
  for (const key of keys) {
    if (key in edited && !same((base as Record<string, unknown>)[key], (edited as Record<string, unknown>)[key])) {
      changes[key] = (edited as Record<string, unknown>)[key]
    }
  }

  return changes
}

export interface Merge {
  /** Changes that can go straight through on the newer row. */
  clean: Record<string, unknown>
  /** Fields both sides changed to different values. */
  conflicts: { key: string, mine: unknown, theirs: unknown }[]
}

export function mergeChanges(base: object, changes: Record<string, unknown>, current: object): Merge {
  const merge: Merge = { clean: {}, conflicts: [] }
  const was = base as Record<string, unknown>
  const now = current as Record<string, unknown>
  for (const [key, mine] of Object.entries(changes)) {
    if (same(now[key], mine)) continue
    if (same(now[key], was[key])) merge.clean[key] = mine
    else merge.conflicts.push({ key, mine, theirs: now[key] })
  }

  return merge
}
