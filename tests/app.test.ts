import { describe, expect, it } from 'vitest'
import { PROJECT_STATUSES } from '../shared/models/options'
import { calendarDate, daysRemaining, diffDays, dueParts } from '../app/utils/dates'
import { cardView, clientView, groupByStatus, groupSorted, projectView, todoItems } from '../app/utils/derive'
import { grouped, num, pounds, sortText } from '../app/utils/format'
import { monthlyLedger } from '../app/utils/ledger'
import { changesBetween, mergeChanges, normal, same } from '../app/utils/merge'
import { formatURL, validURL } from '../app/utils/url'
import { buildYearlyAccounts } from '../app/utils/yearlyAccounts'
import type { Card, Client, List, Project } from '../shared/types'

const client = (id: number, name: string, extra: Partial<Client> = {}) => ({ id, business_name: name, business_shortname: name.toLowerCase().replaceAll(' ', '-'), version: 1, ...extra }) as Client
const project = (id: number, clientId: number, extra: Partial<Project> = {}) => ({ id, client_id: clientId, name: `Project ${id}`, status: 'On-Going', ongoing: 0, version: 1, ...extra }) as Project
const list = (id: string, projectId: number, position: string) => ({ id, project_id: projectId, title: id, archived: 0, position, version: 1 }) as List
const card = (id: string, listId: string, position: string, due: string | null = null) => ({ id, list_id: listId, title: id, description: null, due_date: due, archived: 0, position, version: 1 }) as Card

describe('accounting years', () => {
  const incorporation = '2020/09/15'
  const month = (date: string, sales: number, expenses: number) => ({ month: date, sales: String(sales), expenses: String(expenses) })
  const months = [month('2022/09/30', 600, 60), month('2020/09/15', 100, 10), month('2021/10/01', 500, 50), month('2020/10/01', 200, 20), month('2021/09/30', 400, 40), month('2021/01/01', 300, 30)]

  it('groups months into 1 October to 30 September years and marks the current one', () => {
    const original = JSON.stringify(months)
    const accounts = buildYearlyAccounts(months, incorporation, new Date(2022, 8, 30))
    expect(accounts).toEqual([
      { label: '15 Sept 2020 – 30 Sept 2021', revenue: 1000, expenses: 100, netProfit: 900, netProfitMargin: 90 },
      { label: '1 Oct 2021 – 30 Sept 2022 (YTD)', revenue: 1100, expenses: 110, netProfit: 990, netProfitMargin: 90 }
    ])
    expect(JSON.stringify(months)).toBe(original)
    expect(accounts.reduce((total, year) => total + year.revenue, 0)).toBe(2100)
  })

  it('marks exactly one year as current around each boundary', () => {
    const withNext = [...months, month('2022-10-01T00:00:00Z', 700, 70)]
    for (const today of [new Date(2022, 9, 1), new Date(2023, 0, 1), new Date(2023, 8, 30)]) {
      const result = buildYearlyAccounts(withNext, incorporation, today)
      expect(result.filter(year => year.label.includes('YTD'))).toHaveLength(1)
      expect(result[2]).toMatchObject({ label: '1 Oct 2022 – 30 Sept 2023 (YTD)', revenue: 700 })
    }
    for (const today of [new Date(2020, 8, 20), new Date(2020, 9, 1), new Date(2021, 0, 1), new Date(2021, 8, 30)]) {
      expect(buildYearlyAccounts(months.slice(1), incorporation, today)[0]!.label).toBe('15 Sept 2020 – 30 Sept 2021 (YTD)')
    }
  })

  it('reads ISO dates, handles leap days, zero sales and no months', () => {
    const iso = buildYearlyAccounts([month('2023-10-01', 10.25, 2.5), month('2024-02-29', 20.5, 3.25), month('2024-09-30', 30.75, 4.5), month('2024-10-01', 40, 5)], '2020-09-15', new Date(2024, 9, 1))
    expect(iso[0]).toMatchObject({ label: '1 Oct 2023 – 30 Sept 2024', revenue: 61.5, expenses: 10.25 })
    expect(iso[1]!.label).toBe('1 Oct 2024 – 30 Sept 2025 (YTD)')
    expect(buildYearlyAccounts([month('2022/10/01', 0, 25)], incorporation, new Date(2022, 10, 1))[0]).toMatchObject({ netProfit: -25, netProfitMargin: 0 })
    expect(buildYearlyAccounts([], incorporation)).toEqual([])
  })
})

describe('derived project and client data', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')

  it('works out how long a project took, from its dates and status', () => {
    const acme = client(1, 'Acme Bakery')
    const done = projectView(project(1, 1, { name: 'My Site', status: 'Completed', enquiry_date: '2026-01-01', start_date: '2026-01-11', completion_date: '2026-02-10' }), acme, now)
    expect(done).toMatchObject({ client_name: 'Acme Bakery', link: '/client/acme-bakery#my-site', daysToStart: 10, daysToComplete: 30, daysWithUs: 0 })
    const running = projectView(project(2, 1, { enquiry_date: '2026-11-01', start_date: '2026-11-15', status: 'On-Going' }), acme, now)
    expect(running.daysToComplete).toBe('31+')
    expect(running.daysWithUs).toBe(31)
    expect(projectView(project(3, 1, { enquiry_date: '2026-11-01', start_date: '2026-11-15', ongoing: 1 }), acme, now).daysToComplete).toBe(0)
  })

  it('adds up a client\'s money across its projects, treating Pandle expenses as negative', () => {
    const view = clientView(client(1, 'Acme'), [
      project(1, 1, { bb_revenue: '100.00', bb_expenses: '10.00', pandle_income: '400.50', pandle_expenses: '-60.25', completion_amount: '500.00' }),
      project(2, 1, { bb_revenue: null, pandle_income: null, pandle_expenses: null, completion_amount: '250.00' })
    ])
    expect(view).toMatchObject({ revenue: 500.5, expenses: 70.25, completion_amount: 750 })
    expect(view.profit).toBeCloseTo(430.25)
    expect(view.profit_margin).toBeCloseTo((430.25 / 500.5) * 100)
    expect(clientView(client(2, 'Loss'), [project(3, 2, { bb_expenses: '50.00' })]).profit_margin).toBe(0)
  })

  it('groups projects by status, leaving clients without one under Other', () => {
    const clients = [clientView(client(1, 'A'), []), clientView(client(2, 'B'), [])]
    const projects = [projectView(project(1, 1, { status: 'Hot Lead' }), clients[0]), projectView(project(2, 1, { status: 'On-Going' }), clients[0])]
    const result = groupByStatus(clients, projects)
    expect(Object.keys(result)).toEqual([...PROJECT_STATUSES, 'Other'])
    expect(result['Hot Lead']).toHaveLength(1)
    expect(result['On-Going']).toHaveLength(1)
    expect(result.Other.map(other => other.id)).toEqual([2])
  })

  it('orders lists and cards by position and breaks ties by id', () => {
    const groups = groupSorted([card('b', 'l', 'a1'), card('c', 'l', 'a0'), card('a', 'l', 'a1'), card('z', 'm', 'a0')], row => row.list_id)
    expect(groups.get('l')!.map(row => row.id)).toEqual(['c', 'a', 'b'])
    expect(groups.get('m')).toHaveLength(1)
  })
})

describe('due dates and to-dos', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')

  it('reads a due date as a calendar day and describes how far away it is', () => {
    expect(dueParts('2026-05-04')).toMatchObject({ day: 'Monday', dayNo: 4, month: 'May' })
    expect(dueParts(null)).toBeNull()
    const parts = dueParts('2026-12-18')!
    expect(daysRemaining(parts.unix, now)).toBe('3 days left')
    // Measured from midnight the gap is a whole number of days. Part days round, as they always have.
    const midnight = Date.parse('2026-12-15T00:00:00Z')
    expect(daysRemaining(dueParts('2026-12-10')!.unix, midnight)).toBe('5 days overdue')
    expect(daysRemaining(dueParts('2026-12-15')!.unix, Date.parse('2026-12-16T00:00:00Z'))).toBe('Due today')
    expect(diffDays('2026-12-01', '2026-12-11')).toBe(10)
    expect(calendarDate('2026/04/09').getDate()).toBe(9)
  })

  it('marks a card overdue, due soon or neither', () => {
    expect(cardView(card('a', 'l', 'a0', '2026-12-10'), now)).toMatchObject({ overdue: true, due: false })
    expect(cardView(card('b', 'l', 'a0', '2026-12-17'), now)).toMatchObject({ overdue: false, due: true })
    expect(cardView(card('c', 'l', 'a0', '2027-01-30'), now)).toMatchObject({ overdue: false, due: false })
    expect(cardView(card('d', 'l', 'a0'), now)).toMatchObject({ parts: null, overdue: false })
  })

  it('lists overdue and upcoming cards, soonest first, across projects', () => {
    const projects = [projectView(project(1, 1), client(1, 'A'), now), projectView(project(2, 1, { status: 'In House' }), client(1, 'A'), now)]
    const lists = groupSorted([list('l1', 1, 'a0'), list('l2', 2, 'a0')], row => row.project_id)
    const cards = groupSorted([card('late', 'l1', 'a0', '2026-12-01'), card('soon', 'l1', 'a1', '2026-12-20'), card('sooner', 'l2', 'a0', '2026-12-17'), card('none', 'l2', 'a1')], row => row.list_id)
    expect(todoItems(projects, lists, cards, 'overdue', now).map(item => item.card.id)).toEqual(['late'])
    expect(todoItems(projects, lists, cards, 'due', now).map(item => [item.card.id, item.project.status])).toEqual([['sooner', 'In House'], ['soon', 'On-Going']])
  })
})

describe('merging concurrent edits', () => {
  it('treats empty values, flags and numbers consistently', () => {
    expect(normal('')).toBeNull()
    expect(normal(undefined)).toBeNull()
    expect(same(true, 1)).toBe(true)
    expect(same(false, 0)).toBe(true)
    expect(same('12.50', '12.50')).toBe(true)
    expect(same('a', 'b')).toBe(false)
  })

  it('finds only the fields a person changed', () => {
    const base: Record<string, unknown> = { title: 'A', about: null, ongoing: 0, price: '9.00' }
    expect(changesBetween(base, { title: 'B', about: '', ongoing: false, price: '9.00' }, ['title', 'about', 'ongoing', 'price'])).toEqual({ title: 'B' })
    expect(changesBetween(base, { title: 'A' }, ['title'])).toEqual({})
  })

  it('merges fields nobody else touched and flags only fields both changed', () => {
    const base = { title: 'A', date: '2026-01-01', note: 'x' }
    const current = { title: 'Z', date: '2026-01-01', note: 'y' }
    const merged = mergeChanges(base, { title: 'B', date: '2026-02-02', note: 'y' }, current)
    expect(merged.clean).toEqual({ date: '2026-02-02' })
    expect(merged.conflicts).toEqual([{ key: 'title', mine: 'B', theirs: 'Z' }])
  })

  it('drops a change someone else already made to the same value', () => {
    expect(mergeChanges({ a: '1' }, { a: '2' }, { a: '2' })).toEqual({ clean: {}, conflicts: [] })
  })
})

describe('project ledger by month', () => {
  it('subtracts bank payments, shows expenses as positive and sorts by month', () => {
    const months = monthlyLedger([
      { kind: 'income', date: '2025/09/03', type: 'Invoice', amount: '1800.00' },
      { kind: 'income', date: '2025/09/20', type: 'BankPayment', amount: '100.00' },
      { kind: 'expense', date: '2025/09/10', type: 'Bill', amount: '350.00' },
      { kind: 'income', date: '2025-06-12', type: 'Invoice', amount: '1500.00' },
      { kind: 'income', date: null, type: 'Invoice', amount: '5.00' }
    ])
    expect(months).toEqual([
      { month: '2025-06', income: 1500, expenses: 0, net: 1500 },
      { month: '2025-09', income: 1700, expenses: 350, net: 1350 }
    ])
  })
})

describe('formatting helpers', () => {
  it('formats money and reads decimals held as text', () => {
    expect(num('12.5')).toBe(12.5)
    expect(num(null)).toBe(0)
    expect(num('junk')).toBe(0)
    expect(grouped(1234567.891)).toBe('1,234,567.89')
    expect(pounds(-3)).toBe('-£3.00')
    expect(pounds(1234.5)).toBe('£1,234.50')
    expect(pounds(1234.5, false)).toBe('£1234.50')
    expect(['b', 'A', 'c'].sort(sortText)).toEqual(['A', 'b', 'c'])
  })

  it('recognises links and shortens them to the host', () => {
    expect(validURL('https://www.example.com/page')).toBe(true)
    expect(validURL('renew')).toBe(false)
    expect(formatURL('https://www.example.com/a/b')).toBe('www.example.com')
    expect(formatURL('not a url')).toBe('not a url')
  })
})
