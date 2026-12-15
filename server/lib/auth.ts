import { createError, getHeader, getRequestURL, setHeader, type H3Event } from 'h3'
import { originAllowed, verifyAccess } from './access'
import type { Bindings } from './env'

const reads = ['GET', 'HEAD']

// Cloudflare Access is the front door. The Worker still verifies its token, so it is safe if the route is ever exposed.
export async function authorize(event: H3Event, env: Bindings) {
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  if (!await verifyAccess(getHeader(event, 'cf-access-jwt-assertion'), env)) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (reads.includes(event.method)) return
  if (env.WRITE_ENABLED !== 'true') throw createError({ statusCode: 503, statusMessage: 'Read-only mode' })
  if (!originAllowed(getHeader(event, 'origin') ?? null, getRequestURL(event).origin, env)) {
    throw createError({ statusCode: 403, statusMessage: 'Origin denied' })
  }
}
