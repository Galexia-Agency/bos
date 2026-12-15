// Messages the server pushes to every open tab. Edits travel over HTTP; the socket only announces what changed.
// A receiver applies an `upserted` row only when its `version` is newer than the one it already holds.
import type { Card, Client, Contact, List, Product, Project } from './types'

export interface Entities {
  client: Client
  contact: Contact
  product: Product
  project: Project
  list: List
  card: Card
}

export type BosEvent =
  | { [K in keyof Entities]: { type: `${K}.upserted`, data: Entities[K] } }[keyof Entities]
  | { type: 'list.deleted', id: string, project_id: number }
  | { type: 'card.deleted', id: string, list_id: string }
  | { type: 'sync.finished', job: 'monthly-stats' | 'project-profit-loss' }

export const SOCKET_PATH = '/ws'
