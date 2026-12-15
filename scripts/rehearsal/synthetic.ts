// A made-up copy of production with the same shape and scale as the audit found: the same row counts, the same awkward
// cases (empty and null boards, duplicate card ids, other assignees, Cloudinary pictures, addresses that disagree with
// their columns, a board over 200 KB, one stray list row). Deterministic, so a rehearsal can be repeated and compared.
import { PHP_VERSIONS, PROJECT_STATUSES } from '../../shared/models/options'
import type { Dataset, Row } from '../migration/source'

function random(seed: number) {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const expected = {
  clients: 122, contacts: 107, projects: 193, products: 13, months: 70, projectsWithBoards: 145, lists: 459, cards: 4376,
  renamedCardIds: 2, droppedAssignees: 115, cloudinaryCards: 33, clientsWithAddress: 104, addressesDiffer: 50
}

const words = ['renew', 'update', 'fix', 'send', 'review', 'design', 'launch', 'migrate', 'plugin', 'invoice', 'domain', 'backup', 'logo', 'menu', 'checkout', 'banner', 'analytics', 'speed', 'security', 'content']
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n: number) => String(n).padStart(2, '0')

export function syntheticDataset(seed = 2026): Dataset {
  const rand = random(seed)
  const int = (max: number) => Math.floor(rand() * max)
  const pick = <T>(items: readonly T[]) => items[int(items.length)]!
  const hex = (n: number) => Array.from({ length: n }, () => int(16).toString(16)).join('')
  const stamp = (year: number, month: number, d: number) => `${year}-${pad(month)}-${pad(d)} 09:00:00.000`

  const clients: Row[] = Array.from({ length: expected.clients }, (_, i) => {
    const id = i + 1
    const name = `${pick(words)} ${pick(words)} ${id}`
    const hasAddress = id <= expected.clientsWithAddress
    const differs = id <= expected.addressesDiffer
    const address = { line1: `${id} High Street`, line2: '', line3: '', town: 'Leeds', county: 'West Yorkshire', postcode: `LS${id % 20} 1AA`, country: 'United Kingdom' }

    return {
      id, business_name: name, business_shortname: name.replaceAll(' ', '-'), about: id % 3 ? 'About this client.' : null,
      address: hasAddress ? JSON.stringify(address) : (id % 2 ? '' : null),
      address_line_1: hasAddress && !differs ? address.line1 : (differs ? 'old line' : null), address_line_2: null, address_line_3: null,
      address_town: hasAddress && !differs ? address.town : null, address_county: hasAddress && !differs ? address.county : null,
      address_postcode: hasAddress && !differs ? address.postcode : null, address_country: hasAddress && !differs ? address.country : null,
      source: pick(['Referral', 'Google', 'Facebook', 'Instagram']), pandle_id: id % 2 ? String(1000 + id) : null,
      billing_email: `accounts${id}@example.test`, version: 1, created_at: stamp(2021, 1 + (id % 12), 1 + (id % 28)), updated_at: stamp(2026, 1 + (id % 12), 1 + (id % 28))
    }
  })

  const contacts: Row[] = Array.from({ length: expected.contacts }, (_, i) => ({
    id: i + 1, client_id: (i % expected.clients) + 1, f_name: `First${i}`, l_name: `Last${i}`, tel: `0113 496 ${1000 + i}`, email: `contact${i}@example.test`,
    role: i % 3 ? 'Owner' : null, facebook: null, google_contact_id: `people/c${i}`, title: pick(['Male', 'Female', 'Other']), version: 1, created_at: stamp(2022, 1, 1), updated_at: stamp(2026, 1, 1)
  }))

  // ---- projects, boards and ledgers -------------------------------------------------------------------------
  const projects: Row[] = []
  const seenCardIds: string[] = []
  let cardTotal = 0
  let cloudinaryLeft = expected.cloudinaryCards
  let otherAssigneesLeft = expected.droppedAssignees
  // 193 projects: 145 with real boards, then 32 empty arrays, 11 empty strings and 5 NULLs.
  const emptyKinds = [...Array(32).fill('[]'), ...Array(11).fill(''), ...Array(5).fill(null)] as (string | null)[]
  const boardCount = expected.projectsWithBoards
  const cardsPerBoard: number[] = Array(boardCount).fill(0)
  // One very large board, as production has (about 200 KB), and the rest spread out.
  const BIG_BOARD_CARDS = 280
  for (let i = 0; i < expected.cards; i++) cardsPerBoard[i < BIG_BOARD_CARDS ? 0 : 1 + int(boardCount - 1)]!++
  // The biggest board: one project with a very large list, as production has (218 KB).
  const listsPerBoard: number[] = Array.from({ length: boardCount }, () => 1 + int(4))
  let adjust = expected.lists - listsPerBoard.reduce((sum, n) => sum + n, 0)
  for (let i = 0; adjust !== 0; i = (i + 1) % boardCount) { const step = adjust > 0 ? 1 : -1; if (listsPerBoard[i]! + step >= 1) { listsPerBoard[i]! += step; adjust -= step } }

  for (let p = 0; p < expected.projects; p++) {
    const id = p + 1
    const client = clients[int(clients.length)]!
    const status = pick(PROJECT_STATUSES)
    let lists: string | null
    if (p < boardCount) {
      const listCount = listsPerBoard[p]!
      let remaining = cardsPerBoard[p]!
      const board = Array.from({ length: listCount }, (_, l) => {
        const here = l === listCount - 1 ? remaining : Math.min(remaining, Math.ceil(remaining / (listCount - l)))
        remaining -= here
        const items = Array.from({ length: here }, (_, c) => {
          cardTotal++
          let cardId = `${hex(8)}-${hex(4)}-1${hex(3)}-${hex(4)}-${hex(12)}`
          // Two cards share an id with an earlier card, as production does.
          if ((cardTotal === 900 || cardTotal === 3100) && seenCardIds.length) cardId = seenCardIds[100]!
          seenCardIds.push(cardId)
          const due = rand() < 0.15 ? `2026-${pad(1 + int(12))}-${pad(1 + int(28))}` : null
          const date = due ? new Date(`${due}T00:00:00Z`) : null
          let description: string | null = rand() < 0.4 ? `<p>${pick(words)} ${pick(words)} ${pick(words)}.</p>` : (rand() < 0.1 ? '<p></p>' : null)
          // One project holds a very large board.
          if (p === 0) description = `<p>${'The quick brown fox jumps over the lazy dog. '.repeat(9)}</p>`
          if (cloudinaryLeft > 0 && cardTotal % 130 === 7) { description = `<p><img src="https://res.cloudinary.com/galexia/image/upload/v1700000000/BOS/${hex(12)}.png" loading="lazy"></p>`; cloudinaryLeft-- }
          const assignee = otherAssigneesLeft > 0 && cardTotal % 38 === 3 ? 'someone@galexia.agency' : 'joe@galexia.agency'
          if (assignee !== 'joe@galexia.agency') otherAssigneesLeft--

          return {
            id: cardId, title: `${pick(words)} ${pick(words)} ${c + 1}`, description, date: due, dateUNIX: date ? Number(date) : null,
            dayNo: date ? date.getUTCDate() : null, day: date ? days[date.getUTCDay()] : null, month: date ? months[date.getUTCMonth()] : null,
            createdDate: 1700000000000 + cardTotal * 1000, updatedDate: 1700000500000 + cardTotal * 1000, clientName: client.business_name,
            clientShortName: client.business_shortname, updatedBy: 'joe@galexia.agency', assignee, ...(rand() < 0.08 ? { archived: true } : {})
          }
        })

        return { id: `${hex(8)}-${hex(4)}-1${hex(3)}-${hex(4)}-${hex(12)}`, title: pick(['To do', 'In progress', 'Waiting', 'Done', 'Ideas']), items, ...(rand() < 0.05 ? { archived: true } : {}) }
      })
      lists = JSON.stringify(board)
    } else {
      lists = p - boardCount < emptyKinds.length ? emptyKinds[p - boardCount]! : '[]'
    }

    // About a third of projects have a Pandle ledger.
    let incomeJson: string | null = null
    let expensesJson: string | null = null
    let income: string | null = null
    let expenses: string | null = null
    if (p % 3 === 0 && p > 0) {
      const ledger = (kind: 'income' | 'expense') => Array.from({ length: 5 + int(60) }, (_, n) => ({
        id: String(100000 + id * 1000 + n + (kind === 'expense' ? 500 : 0)), type: kind === 'income' ? 'income_transactions' : 'expense_transactions',
        attributes: { 'total-amount': (10 + int(2000) + rand()).toFixed(2), type: rand() < 0.2 ? 'BankPayment' : (kind === 'income' ? 'Invoice' : 'Bill'), date: `20${22 + int(5)}/${pad(1 + int(12))}/${pad(1 + int(28))}`, reference: `REF-${hex(6)}` }
      }))
      const total = (items: ReturnType<typeof ledger>) => items.reduce((sum, item) => item.attributes.type === 'BankPayment' ? sum - Number(item.attributes['total-amount']) : sum + Number(item.attributes['total-amount']), 0)
      const inc = ledger('income')
      const exp = ledger('expense')
      incomeJson = JSON.stringify(inc)
      expensesJson = JSON.stringify(exp)
      income = total(inc).toFixed(2).replace(/\.?0+$/, '')
      expenses = total(exp).toFixed(2).replace(/\.?0+$/, '')
    }

    projects.push({
      id, client_id: client.id as number, name: `Project ${id}`, status, hosting: pick(['Digital Ocean', 'Netlify', 'Cloudflare Workers', null]),
      php: id % 3 ? pick([...PHP_VERSIONS, null, '']) : null, github_url: null, drive_url: null, project_url: id % 2 ? `https://site${id}.example.test` : null,
      project_login_url: null, pandle_id: income !== null ? String(5000 + id) : null, completion_amount: id % 7 === 0 ? '1500.00' : null,
      bb_revenue: id % 5 === 0 ? '800.00' : null, bb_expenses: id % 5 === 0 ? '120.00' : null, viewer: null, contributor: null, admin: 'joe@galexia.agency',
      enquiry_date: '2023-01-10', start_date: '2023-02-01', ongoing: id % 9 === 0 ? 1 : 0, completion_date: null, lists, pandle_income_transactions: incomeJson,
      pandle_expenses_transactions: expensesJson, pandle_income: income, pandle_expenses: expenses, version: 1, created_at: stamp(2023, 1, 10), updated_at: stamp(2026, 1, 1)
    })
  }

  const products: Row[] = Array.from({ length: expected.products }, (_, i) => ({
    id: i + 1, name: `Product ${i + 1}`, type: pick(['One-off', 'Monthly', 'Yearly']), price: (5 + i * 7.5).toFixed(2), version: 1, created_at: stamp(2024, 1, 1), updated_at: stamp(2024, 1, 1)
  }))

  const pandleDashboard: Row[] = Array.from({ length: expected.months }, (_, i) => {
    const date = new Date(Date.UTC(2021, 3 + i, 1))
    const sales = 2000 + int(5000)
    const expenses = 800 + int(2000)

    return { month: `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/01`, sales: String(sales), expenses: String(expenses), profit_loss: String(sales - expenses), cash_flow: String(sales - expenses - 200), updated_at: stamp(2026, 12, 1) }
  })

  // The one list row production already has, with no cards.
  const lists: Row[] = [{ id: 'stray-list', title: 'Stray', archived: 0, project_id: 1, position: 'a0', version: 1, created_at: stamp(2026, 12, 1), updated_at: stamp(2026, 12, 1) }]

  return {
    records: { clients, contacts, projects, domains: [], products, lists, cards: [], pandleDashboard },
    sequences: { clients: clients.length, contacts: contacts.length, projects: projects.length, products: products.length }
  }
}
