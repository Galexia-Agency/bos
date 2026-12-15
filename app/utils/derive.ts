// Everything the screens show that is computed from the raw rows. Pure, so it is easy to test.
import { PROJECT_STATUSES } from '../../shared/models/options'
import { byPosition } from '../../shared/position'
import { safeURL } from '../../shared/slug'
import type { Card, Client, List, Project } from '../../shared/types'
import { diffDays, dueParts } from './dates'
import { num } from './format'

export interface ProjectView extends Project {
  client_name: string
  client_shortname: string
  link: string
  daysToStart: number
  daysToComplete: number | string
  daysWithUs: number
}

export function projectView(project: Project, client: Client | undefined, now = Date.now()): ProjectView {
  const view: ProjectView = {
    ...project, client_name: client?.business_name ?? '', client_shortname: client?.business_shortname.toLowerCase() ?? '',
    link: `/client/${client?.business_shortname.toLowerCase() ?? ''}#${safeURL(project.name)}`,
    daysToStart: 0, daysToComplete: 0, daysWithUs: 0
  }
  if (project.enquiry_date && project.start_date) {
    view.daysToStart = diffDays(project.enquiry_date, project.start_date, now)
    if (!project.ongoing) {
      view.daysToComplete = project.completion_date
        ? diffDays(project.start_date, project.completion_date, now)
        : `${diffDays(project.start_date, null, now)}+`
    }
    if (project.status === 'On-Going') view.daysWithUs = diffDays(project.start_date, null, now)
  }

  return view
}

export interface ClientView extends Client {
  revenue: number
  expenses: number
  profit: number
  profit_margin: number
  completion_amount: number
}

/** A client's money is the sum over its projects: pre-business figures plus what Pandle reports. Pandle expenses are negative. */
export function clientView(client: Client, projects: Project[]): ClientView {
  let revenue = 0
  let expenses = 0
  let completion = 0
  for (const project of projects) {
    expenses += num(project.bb_expenses) + Math.abs(num(project.pandle_expenses))
    revenue += num(project.bb_revenue) + num(project.pandle_income)
    completion += num(project.completion_amount)
  }
  const profit = revenue - expenses

  return { ...client, revenue, expenses, profit, profit_margin: profit > 0 ? (profit / revenue) * 100 : 0, completion_amount: completion }
}

export type Grouped = Record<typeof PROJECT_STATUSES[number], ProjectView[]> & { Other: ClientView[] }

/** Projects by status for the sidebar and charts. A client with no project in any status shows under "Other". */
export function groupByStatus(clients: ClientView[], projects: ProjectView[]): Grouped {
  const grouped = Object.fromEntries([...PROJECT_STATUSES.map(status => [status, []]), ['Other', []]]) as unknown as Grouped
  const placed = new Set<number>()
  for (const client of clients) {
    for (const project of projects) {
      if (project.client_id !== client.id || !(project.status in grouped)) continue
      grouped[project.status].push(project)
      placed.add(client.id)
    }
    if (!placed.has(client.id)) grouped.Other.push(client)
  }

  return grouped
}

export function groupSorted<T extends { position: string, id: string | number }, K>(rows: T[], key: (row: T) => K) {
  const groups = new Map<K, T[]>()
  for (const row of [...rows].sort(byPosition)) {
    const group = groups.get(key(row))
    if (group) group.push(row)
    else groups.set(key(row), [row])
  }

  return groups
}

export interface CardView {
  parts: ReturnType<typeof dueParts>
  overdue: boolean
  due: boolean
}

export function cardView(card: Card, now = Date.now()): CardView {
  const parts = dueParts(card.due_date)
  const unix = parts?.unix ?? 0

  return { parts, overdue: !!parts && unix < now, due: !!parts && unix > now && now > unix - 3 * 86400000 }
}

export interface Todo {
  card: Card
  list: List
  project: ProjectView
  unix: number
}

/** Cards with a due date, oldest first. "overdue" are past, "due" are still to come. */
export function todoItems(
  projects: ProjectView[], listsByProject: Map<number, List[]>, cardsByList: Map<string, Card[]>, kind: 'overdue' | 'due', now = Date.now()
) {
  const items: Todo[] = []
  for (const project of projects) {
    for (const list of listsByProject.get(project.id) ?? []) {
      for (const card of cardsByList.get(list.id) ?? []) {
        const unix = dueParts(card.due_date)?.unix
        if (unix === undefined) continue
        if (kind === 'overdue' ? unix < now : unix > now) items.push({ card, list, project, unix })
      }
    }
  }

  return items.sort((a, b) => a.unix - b.unix)
}
