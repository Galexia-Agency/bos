import { defineStore } from 'pinia'
import type { BosEvent } from '~~/shared/events'
import { cardFields, clientFields, contactFields, listFields, productFields, projectFields, type Field } from '~~/shared/models/fields'
import { between } from '~~/shared/position'
import type { Bootstrap, Card, Client, Contact, List, PandleMonth, Product, Project } from '~~/shared/types'
import { cardView, clientView, groupByStatus, groupSorted, projectView, todoItems } from '~/utils/derive'
import { changesBetween, mergeChanges } from '~/utils/merge'
import { sortText } from '~/utils/format'
import type { LedgerRow } from '~/utils/ledger'

export interface Rows { client: Client, contact: Contact, product: Product, project: Project, list: List, card: Card }
export type Kind = keyof Rows
type Versioned = { id: number | string, version: number }

const fieldMaps: Record<Kind, Record<string, Field>> = {
  client: clientFields, contact: contactFields, product: productFields, project: projectFields, list: listFields, card: cardFields
}
const paths: Record<Kind, string> = {
  client: '/api/clients', contact: '/api/contacts', product: '/api/products', project: '/api/projects', list: '/api/lists', card: '/api/cards'
}
/** Fields a person can edit, in form order. */
export const editableKeys = (kind: Kind) => Object.entries(fieldMaps[kind]).filter(([, field]) => !field.hidden).map(([key]) => key)

export const useDataStore = defineStore('data', () => {
  const ui = useUiStore()
  const clients = ref<Client[]>([])
  const contacts = ref<Contact[]>([])
  const products = ref<Product[]>([])
  const projects = ref<Project[]>([])
  const lists = ref<List[]>([])
  const cards = ref<Card[]>([])
  const months = ref<PandleMonth[]>([])
  const syncs = ref<Record<string, number>>({})
  const incorporation = ref('')
  const loaded = ref(false)
  const tables = { client: clients, contact: contacts, product: products, project: projects, list: lists, card: cards } as unknown as Record<Kind, Ref<Versioned[]>>

  // ---- derived -------------------------------------------------------------------------------------------
  const clientById = computed(() => new Map(clients.value.map(client => [client.id, client])))
  const clientViews = computed(() => [...clients.value].sort((a, b) => sortText(a.business_shortname, b.business_shortname)).map(client => clientView(client, projects.value.filter(project => project.client_id === client.id))))
  const clientByShortname = computed(() => new Map(clientViews.value.map(client => [client.business_shortname.toLowerCase(), client])))
  const projectViews = computed(() => projects.value.map(project => projectView(project, clientById.value.get(project.client_id))).sort((a, b) => sortText(a.client_name, b.client_name)))
  const projectById = computed(() => new Map(projectViews.value.map(project => [project.id, project])))
  const grouped = computed(() => groupByStatus(clientViews.value, projectViews.value))
  const listsByProject = computed(() => groupSorted(lists.value, list => list.project_id))
  const cardsByList = computed(() => groupSorted(cards.value, card => card.list_id))
  const contactsByClient = computed(() => Map.groupBy(contacts.value, contact => contact.client_id))
  const overdue = computed(() => todoItems(projectViews.value, listsByProject.value, cardsByList.value, 'overdue'))
  const upcoming = computed(() => todoItems(projectViews.value, listsByProject.value, cardsByList.value, 'due'))

  // ---- loading and live updates --------------------------------------------------------------------------
  async function load() {
    const data = await api<Bootstrap>('/api/bootstrap')
    clients.value = data.clients
    contacts.value = data.contacts
    products.value = data.products
    projects.value = data.projects
    lists.value = data.lists
    cards.value = data.cards
    months.value = data.months
    syncs.value = data.syncs
    incorporation.value = data.incorporation
    loaded.value = true
  }

  /** Put a row in its table, unless we already hold that version or a newer one. */
  function upsert<K extends Kind>(kind: K, row: Rows[K]) {
    const table = tables[kind]
    const at = table.value.findIndex(existing => existing.id === row.id)
    if (at === -1) table.value = [...table.value, row]
    else if (table.value[at]!.version < row.version) table.value = table.value.with(at, row)
  }

  function apply(event: BosEvent) {
    switch (event.type) {
      case 'list.deleted':
        lists.value = lists.value.filter(list => list.id !== event.id)
        cards.value = cards.value.filter(card => card.list_id !== event.id)
        break
      case 'card.deleted':
        cards.value = cards.value.filter(card => card.id !== event.id)
        break
      case 'sync.finished':
        void load()
        break
      default:
        upsert(event.type.split('.')[0] as Kind, event.data as never)
    }
  }

  // ---- saving --------------------------------------------------------------------------------------------
  async function guard<T>(work: () => Promise<T>) {
    try {
      return await work()
    } catch (error) {
      ui.showError(describe(error))
    }
  }

  async function create<K extends Kind>(kind: K, values: object, url = paths[kind]) {
    const { row } = await api<{ row: Rows[K] }>(url, { method: 'POST', body: values })
    upsert(kind, row)

    return row
  }

  /**
   * Saves only what changed. If someone else saved first, their other changes merge in silently and a person is only
   * asked about a field both of you changed.
   */
  async function save<K extends Kind>(kind: K, base: Rows[K], edited: Partial<Rows[K]>): Promise<Rows[K]> {
    const keys = editableKeys(kind)
    let reference: Rows[K] = base
    let current: Rows[K] = base
    let changes = changesBetween(base, edited, keys)
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!Object.keys(changes).length) return current
      try {
        const { row, warning } = await api<{ row: Rows[K], warning?: string }>(`${paths[kind]}/${current.id}`, { method: 'PATCH', body: { version: current.version, ...changes } })
        upsert(kind, row)
        if (warning) ui.showError(warning)

        return row
      } catch (error) {
        const found = conflictRow<Rows[K]>(error)
        if (!found) throw error
        upsert(kind, found)
        const { clean, conflicts } = mergeChanges(reference, changes, found)
        const chosen: Record<string, unknown> = {}
        for (const conflict of conflicts) {
          chosen[conflict.key] = await ui.resolveConflict({ label: fieldMaps[kind][conflict.key]!.label, field: fieldMaps[kind][conflict.key]!, mine: conflict.mine, theirs: conflict.theirs })
        }
        reference = found
        current = found
        changes = changesBetween(found, { ...clean, ...chosen } as Partial<Rows[K]>, keys)
      }
    }
    throw new Error('Too many edits at once. Reload and try again.')
  }

  // ---- boards --------------------------------------------------------------------------------------------
  const addList = (projectId: number, title: string) => guard(() => create('list', { title }, `/api/projects/${projectId}/lists`))
  const addCard = (listId: string, values: { title: string, description?: string | null, due_date?: string | null }) => guard(() => create('card', values, `/api/lists/${listId}/cards`))

  async function confirmed<T>(text: string, work: () => Promise<T>) {
    if (await ui.askConfirm(text)) return guard(work)
  }

  const setArchived = (kind: 'list' | 'card', row: List | Card, archived: boolean) => guard(() => save(kind, row as never, { archived: archived ? 1 : 0 } as never))
  const archiveList = (list: List) => confirmed('Are you sure you want to archive this list?', () => save('list', list, { archived: 1 }))
  const unarchiveList = (list: List) => confirmed('Are you sure you want to unarchive this list?', () => save('list', list, { archived: 0 }))
  const archiveCard = (card: Card) => confirmed('Are you sure you want to archive this item?', () => save('card', card, { archived: 1 }))
  const unarchiveCard = (card: Card) => confirmed('Are you sure you want to unarchive this item?', () => save('card', card, { archived: 0 }))
  const removeList = (list: List) => confirmed('Are you sure you want to delete this list?', async () => {
    await api(`/api/lists/${list.id}`, { method: 'DELETE' })
    apply({ type: 'list.deleted', id: list.id, project_id: list.project_id })
  })
  const removeCard = (card: Card) => confirmed('Are you sure you want to delete this item?', async () => {
    await api(`/api/cards/${card.id}`, { method: 'DELETE' })
    apply({ type: 'card.deleted', id: card.id, list_id: card.list_id })
  })

  /** Moves show at once and are confirmed by the server, which picks the final position. A failed move reloads the truth. */
  async function move(kind: 'list' | 'card', id: string, siblings: { id: string, position: string }[], previousId: string | null, extra: object = {}) {
    const others = siblings.filter(sibling => sibling.id !== id)
    const before = previousId === null ? null : others.find(sibling => sibling.id === previousId)
    if (previousId !== null && !before) return
    const next = others[previousId === null ? 0 : others.indexOf(before!) + 1]
    const position = between(before?.position ?? null, next?.position ?? null)
    const table = tables[kind]
    const row = table.value.find(existing => existing.id === id) as (Versioned & { position: string }) | undefined
    if (!row) return
    table.value = table.value.map(existing => existing.id === id ? { ...row, ...extra, position } : existing)
    try {
      const { row: saved } = await api<{ row: Rows[typeof kind] }>(`${paths[kind]}/${id}/move`, { method: 'POST', body: { previousId, ...extra } })
      upsert(kind, saved as never)
    } catch (error) {
      ui.showError(describe(error))
      await load()
    }
  }

  const moveList = (list: List, previousId: string | null) => move('list', list.id, listsByProject.value.get(list.project_id) ?? [], previousId)
  const moveCard = (card: Card, listId: string, previousId: string | null) => move('card', card.id, cardsByList.value.get(listId) ?? [], previousId, { listId })

  // ---- Pandle and jobs -----------------------------------------------------------------------------------
  const addClientToPandle = (client: Client) => guard(async () => upsert('client', (await api<{ row: Client }>(`/api/clients/${client.id}/pandle`, { method: 'POST' })).row))
  const addProjectToPandle = (project: Project) => guard(async () => upsert('project', (await api<{ row: Project }>(`/api/projects/${project.id}/pandle`, { method: 'POST' })).row))
  const transactions = (projectId: number) => api<{ rows: LedgerRow[] }>(`/api/projects/${projectId}/transactions`).then(result => result.rows)
  const refreshMonthly = (force: boolean) => guard(async () => {
    months.value = (await api<{ months: PandleMonth[] }>(`/api/jobs/monthly-stats${force ? '?force=true' : ''}`, { method: 'POST' })).months
  })
  const refreshLedgers = () => guard(async () => {
    await api('/api/jobs/project-profit-loss', { method: 'POST' })
    await load()
  })

  return {
    clients, contacts, products, projects, lists, cards, months, syncs, incorporation, loaded,
    clientById, clientViews, clientByShortname, projectViews, projectById, grouped, listsByProject, cardsByList, contactsByClient, overdue, upcoming,
    load, apply, upsert, guard, create, save, cardView,
    addList, addCard, archiveList, unarchiveList, archiveCard, unarchiveCard, removeList, removeCard, setArchived, moveList, moveCard,
    addClientToPandle, addProjectToPandle, transactions, refreshMonthly, refreshLedgers
  }
})
