// One Durable Object holds every open socket and relays events. It uses the hibernation API, so idle tabs cost nothing:
// the object is evicted between messages and the runtime keeps the sockets open and answers pings itself.
import { DurableObject } from 'cloudflare:workers'

export class BosRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  override fetch(request: Request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server!)

    return new Response(null, { status: 101, webSocket: client! })
  }

  /** Called by the API through an RPC stub after a write has committed. Returns how many sockets received it. */
  broadcast(message: string) {
    let sent = 0
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message)
        sent++
      } catch {
        socket.close(1011, 'Send failed')
      }
    }

    return sent
  }

  // Clients only send pings, which are answered above without waking this object.
  webSocketMessage() {}

  webSocketClose(socket: WebSocket, code: number, reason: string) {
    const reserved = [1005, 1006, 1015]
    socket.close(code >= 1000 && code < 5000 && !reserved.includes(code) ? code : 1000, reason)
  }
}
