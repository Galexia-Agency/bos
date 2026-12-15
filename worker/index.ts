// Worker entry. Nitro's build handles every HTTP request; this wrapper adds the WebSocket upgrade and exports the Durable Object.
import { cookie, originAllowed, verifyAccess } from '../server/lib/access'
import { SOCKET_PATH } from '../shared/events'
import nitro from '../.output/server/index.mjs'
import { BosRoom } from './room'

export { BosRoom }

interface Env extends Cloudflare.Env {
  BOS_ROOM: DurableObjectNamespace<BosRoom>
}

async function socket(request: Request, env: Env) {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
  const url = new URL(request.url)
  const config = env as unknown as Parameters<typeof verifyAccess>[1]
  if (!originAllowed(request.headers.get('Origin'), url.origin, config)) return new Response('Origin denied', { status: 403 })
  // Browsers cannot set headers on a WebSocket, but they do send the Access cookie to the same host.
  const token = request.headers.get('Cf-Access-Jwt-Assertion') ?? cookie(request.headers.get('Cookie'), 'CF_Authorization')
  if (!await verifyAccess(token, config)) return new Response('Authentication required', { status: 401 })

  return env.BOS_ROOM.get(env.BOS_ROOM.idFromName('bos')).fetch(request)
}

export default {
  ...nitro,
  fetch(request: Request, env: Env, context: ExecutionContext) {
    if (new URL(request.url).pathname === SOCKET_PATH) return socket(request, env)

    // Static files are served before Nitro's middleware runs, so Access is checked here for every request.
    return verifyAccess(request.headers.get('Cf-Access-Jwt-Assertion'), env as unknown as Parameters<typeof verifyAccess>[1])
      .then(allowed => allowed ? nitro.fetch(request, env, context) : new Response('Authentication required', { status: 401 }))
  }
} satisfies ExportedHandler<Env>
