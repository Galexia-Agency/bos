import { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getProjectCards, searchCards, searchProjects } from '../mcp/boards'
import worker, { createServer, d1Query } from '../mcp/worker'

let db: DatabaseSync
const query = async <Row>(sql: string, params: (string | number)[]) => db.prepare(sql).all(...params) as Row[]

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE clients (id INTEGER, business_name TEXT);
    CREATE TABLE projects (id INTEGER, client_id INTEGER, name TEXT, status TEXT);
    CREATE TABLE lists (id TEXT, project_id INTEGER, title TEXT, archived INTEGER, position TEXT);
    CREATE TABLE cards (id TEXT, list_id TEXT, title TEXT, description TEXT, due_date TEXT, archived INTEGER, position TEXT);
    INSERT INTO clients VALUES (1, 'Example Client');
    INSERT INTO projects VALUES (1, 1, 'Website', 'On-Going'), (2, 1, 'Hosting', 'On-Going');
    INSERT INTO lists VALUES ('queue', 1, 'Queue', 0, 'a0'), ('done', 1, 'Done', 1, 'a1'), ('empty', 1, 'Empty', 0, 'a2'), ('l', 2, 'Queue', 0, 'a0');
    INSERT INTO cards VALUES ('a', 'queue', 'Check certificate', '<p>For the public site</p>', NULL, 0, 'a0'),
      ('b', 'done', 'Old certificate', NULL, NULL, 0, 'a0');
  `)
  db.prepare('INSERT INTO cards VALUES (\'c\', \'l\', \'Renew certificate\', ?, NULL, 0, \'a0\')').run('x'.repeat(450000))
})

afterEach(() => {
  db.close()
  vi.unstubAllGlobals()
})

test('discovers projects and continues browsing using the returned project ID', async () => {
  const page = await searchProjects(query, 'example client', 0, 1)
  expect(page.projects.map(project => project.name)).toEqual(['Website'])
  expect(page.nextAfter).toBe(1)
  expect((await searchProjects(query, '', page.nextAfter!, 1)).projects.map(project => project.name)).toEqual(['Hosting'])
  expect((await searchProjects(query, '%', 0, 5)).projects).toEqual([])
})

test('groups cards in board order with archive filtering, empty lists and paging', async () => {
  const page = await getProjectCards(query, 1, 0, 1, false)
  expect(page.lists[0]).toMatchObject({
    title: 'Queue', cards: [{ title: 'Check certificate', description: 'For the public site' }]
  })
  expect(page.nextOffset).toBe(1)
  expect((await getProjectCards(query, 1, page.nextOffset!, 1, false)).lists).toMatchObject([{ title: 'Empty', cards: [] }])
})

test('searches across projects and continues without skipping matches', async () => {
  const page = await searchCards(query, 'certificate', 1, false, 0)
  expect(page.cards[0]?.card.id).toBe('a')
  expect(page.next).toEqual({ offset: 1 })
  const next = await searchCards(query, 'certificate', 1, false, page.next!.offset)
  expect(next.cards[0]?.card).toMatchObject({ id: 'c', descriptionTruncated: true })
  expect(next.next).toBeNull()
  // Archived lists are included on request, and a client name narrows the search.
  expect((await searchCards(query, 'old certificate', 5, true, 0)).cards.map(item => item.card.id)).toEqual(['b'])
  expect((await searchCards(query, 'example client certificate', 5, false, 0)).cards).toHaveLength(2)
})

test('publishes three read-only MCP tools and refuses unauthenticated HTTP access', async () => {
  const server = createServer(query)
  const client = new Client({ name: 'bos-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  try {
    await client.connect(clientTransport)
    const { tools } = await client.listTools()
    expect(tools.map(tool => [tool.name, tool.annotations?.readOnlyHint])).toEqual([
      ['search_projects', true], ['search_cards', true], ['get_project_cards', true]
    ])
    expect(await client.callTool({ name: 'get_project_cards', arguments: { projectId: 1 } })).toMatchObject({
      content: [{ type: 'text', text: expect.stringContaining('Check certificate') }]
    })
  } finally {
    await client.close()
    await server.close()
  }
  const response = await worker.fetch(new Request('https://bos-mcp.example/mcp', { method: 'POST' }), {
    ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com', ACCESS_AUD: 'bos-mcp',
    DB: {} as D1Database
  })
  expect(response.status).toBe(401)
})

test('serves a read over HTTP with a valid Access assertion and read-only D1 binding', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
  const team = 'mcp-test.cloudflareaccess.com'
  const issuer = `https://${team}`
  const audience = 'bos-mcp'
  const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'mcp-test' })
    .setIssuer(issuer).setAudience(audience).setSubject('user').setExpirationTime('2m').sign(privateKey)
  const key = { ...await exportJWK(publicKey), kid: 'mcp-test' }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    expect(url).toBe(`${issuer}/cdn-cgi/access/certs`)

    return Response.json({ keys: [key] })
  }))
  const prepare = vi.fn((sql: string) => ({
    bind: (...params: (string | number)[]) => ({ all: async () => ({ results: await query(sql, params) }) })
  }))
  const response = await worker.fetch(new Request('https://bos-mcp.example/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Cf-Access-Jwt-Assertion': token
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_projects', arguments: { query: 'Hosting' } } })
  }), {
    ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, DB: { prepare } as unknown as D1Database
  })
  expect(prepare.mock.calls.length).toBeGreaterThan(0)
  expect(prepare.mock.calls.every(([sql]) => /^SELECT /.test(sql))).toBe(true)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ result: { content: [{ text: expect.stringContaining('Hosting') }] } })
})

test('refuses anything but a single SELECT through the D1 binding', async () => {
  const run = d1Query({ prepare: vi.fn() } as unknown as D1Database)
  for (const sql of ['DELETE FROM projects', 'UPDATE projects SET name = 1', 'SELECT 1; DROP TABLE projects']) {
    await expect(run(sql, [])).rejects.toThrow('Only single SELECT')
  }
})
