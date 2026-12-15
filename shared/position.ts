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

/** Sort order for anything with a position. Equal positions (two simultaneous moves) fall back to id so every client agrees. */
export function byPosition(a: { position: string, id: string | number }, b: { position: string, id: string | number }) {
  if (a.position !== b.position) return a.position < b.position ? -1 : 1

  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0
}
