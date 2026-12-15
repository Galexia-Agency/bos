import type { BosEvent } from '../../shared/events'
import type { Bindings } from './env'

/** Announce committed changes to every open tab. A failed broadcast never fails the write: tabs refetch on reconnect. */
export async function publish(env: Pick<Bindings, 'BOS_ROOM'>, ...events: BosEvent[]) {
  if (!events.length) return
  try {
    const room = env.BOS_ROOM.get(env.BOS_ROOM.idFromName('bos'))
    for (const event of events) await room.broadcast(JSON.stringify(event))
  } catch {
    console.warn({ event: 'broadcast-failed', count: events.length })
  }
}
