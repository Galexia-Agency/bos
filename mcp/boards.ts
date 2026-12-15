// Read-only board queries for the MCP tools. Boards live in the `lists` and `cards` tables, in position order.
type Parameter = string | number
export type Query = <Row>(sql: string, params: Parameter[]) => Promise<Row[]>

type Project = { id: number, name: string, client: string | null, status: string }
type Row = {
  list_id: string, list_title: string, list_archived: number,
  card_id: string | null, title: string | null, description: string | null, due_date: string | null, card_archived: number | null
}
type SearchRow = Row & { project_id: number, project_name: string, client: string | null, status: string }
type Card = { id: string, title: string, description: string, dueDate: string | null, archived: boolean }
type List = { id: string, title: string, archived: boolean }

const projectFields = 'p.id, p.name, c.business_name AS client, p.status'
const projectTables = 'FROM projects p LEFT JOIN clients c ON c.id = p.client_id'
const noMarkup = (text: string) => text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const order = 'l.position COLLATE BINARY, l.id, c.position COLLATE BINARY, c.id'

const list = (row: Row): List => ({ id: row.list_id, title: row.list_title, archived: row.list_archived === 1 })
const card = (row: Row): Card => ({
  id: row.card_id!, title: row.title ?? '', description: row.description ? noMarkup(row.description) : '',
  dueDate: row.due_date || null, archived: row.card_archived === 1
})

function preview(item: Card) {
  const maxLength = 1200

  return { ...item, description: item.description.slice(0, maxLength), descriptionTruncated: item.description.length > maxLength }
}

export async function searchProjects(query: Query, text: string, after: number, limit: number) {
  const rows = await query<Project>(
    `SELECT ${projectFields} ${projectTables}
     WHERE p.id > ? AND (instr(lower(p.name), lower(?)) > 0 OR instr(lower(coalesce(c.business_name, '')), lower(?)) > 0)
     ORDER BY p.id LIMIT ?`,
    [after, text, text, limit + 1]
  )
  const projects = rows.slice(0, limit)

  return { projects, nextAfter: rows.length > limit ? projects.at(-1)!.id : null }
}

/** A board page counts a list with no visible cards as one entry, so empty lists still appear. */
export async function getProjectCards(query: Query, projectId: number, offset: number, limit: number, includeArchived: boolean) {
  const [project] = await query<Project>(`SELECT ${projectFields} ${projectTables} WHERE p.id = ?`, [projectId])
  if (!project) return { project: null, lists: [], nextOffset: null }
  const archived = includeArchived ? 1 : 0
  const rows = await query<Row>(
    `SELECT l.id AS list_id, l.title AS list_title, l.archived AS list_archived,
            c.id AS card_id, c.title, c.description, c.due_date, c.archived AS card_archived
     FROM lists l LEFT JOIN cards c ON c.list_id = l.id AND (? = 1 OR c.archived = 0)
     WHERE l.project_id = ? AND (? = 1 OR l.archived = 0)
     ORDER BY ${order} LIMIT ? OFFSET ?`,
    [archived, projectId, archived, limit + 1, offset]
  )
  const groups = new Map<string, List & { cards: ReturnType<typeof preview>[] }>()
  for (const row of rows.slice(0, limit)) {
    const group = groups.get(row.list_id) ?? { ...list(row), cards: [] }
    if (row.card_id) group.cards.push(preview(card(row)))
    groups.set(row.list_id, group)
  }

  return { project, lists: [...groups.values()], nextOffset: rows.length > limit ? offset + limit : null }
}

/** Scans cards in project, list and card order. Each call looks at a bounded number of rows, so follow `next`. */
export async function searchCards(query: Query, text: string, limit: number, includeArchived: boolean, startOffset: number) {
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean)
  const archived = includeArchived ? 1 : 0
  const batchSize = 200
  const batchesPerRequest = 4
  const cards = []
  let offset = startOffset
  for (let batch = 0; batch < batchesPerRequest; batch++) {
    const rows = await query<SearchRow>(
      `SELECT l.id AS list_id, l.title AS list_title, l.archived AS list_archived,
              c.id AS card_id, c.title, c.description, c.due_date, c.archived AS card_archived,
              p.id AS project_id, p.name AS project_name, cl.business_name AS client, p.status
       FROM cards c JOIN lists l ON l.id = c.list_id JOIN projects p ON p.id = l.project_id
       LEFT JOIN clients cl ON cl.id = p.client_id
       WHERE (? = 1 OR (c.archived = 0 AND l.archived = 0))
       ORDER BY p.id, ${order} LIMIT ? OFFSET ?`,
      [archived, batchSize, offset]
    )
    for (const [index, row] of rows.entries()) {
      const item = card(row)
      const haystack = [item.title, item.description, row.list_title, row.project_name, row.client].join(' ').toLowerCase()
      if (!terms.every(term => haystack.includes(term))) continue
      if (cards.length === limit) return { cards, next: { offset: offset + index } }
      cards.push({ project: { id: row.project_id, name: row.project_name, client: row.client, status: row.status }, list: list(row), card: preview(item) })
    }
    offset += rows.length
    if (rows.length < batchSize) return { cards, next: null }
  }

  return { cards, next: { offset } }
}
