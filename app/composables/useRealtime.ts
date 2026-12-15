import { SOCKET_PATH, type BosEvent } from '~~/shared/events'

const PING_MS = 30000

/**
 * Keeps one WebSocket open for the life of the tab. Edits arrive as events and are applied if newer. When the socket
 * comes back after a break, or the tab is shown again, the whole app is refetched, so a missed event cannot leave
 * stale data behind.
 */
export function startRealtime() {
  const data = useDataStore()
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${SOCKET_PATH}`
  let socket: WebSocket | null = null
  let retries = 0
  let reconnect: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let hasConnected = false
  let stopped = false

  function connect() {
    if (stopped || (socket && socket.readyState <= WebSocket.OPEN)) return
    clearTimeout(reconnect)
    const current = new WebSocket(url)
    socket = current
    current.addEventListener('open', () => {
      retries = 0
      if (hasConnected) void data.load().catch(() => {})
      hasConnected = true
      clearInterval(heartbeat)
      heartbeat = setInterval(() => current.readyState === WebSocket.OPEN && current.send('ping'), PING_MS)
    })
    current.addEventListener('message', message => {
      if (message.data === 'pong') return
      try {
        data.apply(JSON.parse(String(message.data)) as BosEvent)
      } catch {
        // An event we cannot read is ignored. The next refetch corrects anything it would have changed.
      }
    })
    current.addEventListener('close', () => {
      clearInterval(heartbeat)
      if (stopped) return
      reconnect = setTimeout(connect, Math.min(1000 * 2 ** retries++, 30000))
    })
  }

  function visibility() {
    if (document.visibilityState !== 'visible' || stopped) return
    if (!socket || socket.readyState > WebSocket.OPEN) {
      retries = 0
      connect()
    }
  }

  document.addEventListener('visibilitychange', visibility)
  connect()

  return () => {
    stopped = true
    clearTimeout(reconnect)
    clearInterval(heartbeat)
    document.removeEventListener('visibilitychange', visibility)
    socket?.close()
  }
}
