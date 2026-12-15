import { createError, getRouterParam, readBody, type H3Event } from 'h3'
import type { z } from 'zod'
import type { Updated } from './records'

export function numericId(event: H3Event) {
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: 'Invalid id' })

  return id
}

export function textId(event: H3Event) {
  const id = getRouterParam(event, 'id')
  if (!id || id.length > 100) throw createError({ statusCode: 400, statusMessage: 'Invalid id' })

  return id
}

/** Parses a JSON body. A failure is a 400 that says which fields were wrong. */
export async function body<Schema extends z.ZodType>(event: H3Event, schema: Schema): Promise<z.output<Schema>> {
  const parsed = schema.safeParse(await readBody(event))
  if (!parsed.success) {
    throw createError({
      statusCode: 400, statusMessage: 'Invalid request body',
      data: { issues: parsed.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })) }
    })
  }

  return parsed.data
}

export const notFound = (what: string) => createError({ statusCode: 404, statusMessage: `${what} not found` })

/** Another write got there first. The response carries the current row so the client can merge. */
export const conflict = (current: unknown) => createError({ statusCode: 409, statusMessage: 'Version conflict', data: { current } })

/** The row from a version-checked write. A stale write is a 409 carrying the current row, a missing row a 404. */
export function unwrap<R, Out = R>(result: Updated<R>, what: string, map: (row: R) => Out = row => row as unknown as Out): Out {
  if (result.status === 'missing') throw notFound(what)
  if (result.status === 'conflict') throw conflict(map(result.row))

  return map(result.row)
}

/** True when a database error is a UNIQUE violation. The driver wraps the SQLite message, so look through `cause`. */
export function isUniqueViolation(error: unknown) {
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    if (String((current as { message?: string }).message ?? current).includes('UNIQUE')) return true
  }

  return false
}
