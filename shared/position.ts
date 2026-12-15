// Fractional indexing: a row's `position` is a string that sorts between its neighbours,
// so moving a list or card rewrites a single row.
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'

/** A key that sorts after `before` and before `after`. Pass null for an open end. */
export function between(before: string | null, after: string | null) {
  return generateKeyBetween(before, after)
}

/** `count` evenly usable keys for a brand new sequence. */
export function initialPositions(count: number) {
  return generateNKeysBetween(null, null, count)
}

/** Position for an item dropped at `index` in an already-sorted list of positions. */
export function positionAt(sorted: string[], index: number) {
  return generateKeyBetween(sorted[index - 1] ?? null, sorted[index] ?? null)
}
