// Runs the built Worker locally with its Durable Object and exercises the API and the WebSocket end to end.
// Needs `pnpm build` first.
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, unlinkSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'

const port = 8794
const origin = `http://127.0.0.1:${port}`
const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwk = JSON.stringify(await exportJWK(publicKey))
const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('smoke')
  .setIssuer('https://test.cloudflareaccess.com').setAudience('bos-tests').setExpirationTime('10m').sign(privateKey)
const headers = { Origin: origin, 'CF-Access-Jwt-Assertion': token, 'Content-Type': 'application/json' }
const vars = `LOCAL_PUBLIC_JWK='${jwk}'
ACCESS_AUD=bos-tests
ACCESS_TEAM_DOMAIN=test.cloudflareaccess.com
ALLOWED_ORIGINS=${origin}
WRITE_ENABLED=true
`
const state = `.wrangler/smoke-${crypto.randomUUID()}`
const wrangler = ['node_modules/wrangler/wrangler-dist/cli.js']
execFileSync(process.execPath, [...wrangler, 'd1', 'migrations', 'apply', 'DB', '--config', 'wrangler.jsonc', '--local', '--persist-to', state], { stdio: ['ignore', 'pipe', 'pipe'] })
let child
let output = ''
let wroteVars = false
const sockets = []

const call = (path, method = 'GET', body, extra = {}) => fetch(origin + path, {
  method, headers: { ...headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(35000)
})
const json = async (path, method, body, status = 200) => {
  const response = await call(path, method, body)
  assert.equal(response.status, status, `${method} ${path} -> ${response.status} ${response.status === status ? '' : (await response.text()).slice(0, 300)}`)

  return response.json()
}

function connect(extra = headers) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: extra })
  const received = []
  const waiting = []
  socket.addEventListener('message', event => {
    received.push(String(event.data))
    for (const check of [...waiting]) check()
  })
  sockets.push(socket)
  const opened = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true })
    socket.addEventListener('error', () => reject(new Error('socket refused')), { once: true })
  })
  // Resolves with the first event (already received or yet to come) that matches.
  const next = (match, ms = 8000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no matching event; saw ${received.map(m => m.slice(0, 60)).join(' | ')}`)), ms)
    const check = () => {
      const found = received.flatMap(text => { try { return [JSON.parse(text)] } catch { return [] } }).find(match)
      if (found) {
        clearTimeout(timer)
        waiting.splice(waiting.indexOf(check), 1)
        resolve(found)
      }
    }
    waiting.push(check)
    check()
  })

  return { socket, opened, next, received }
}

try {
  writeFileSync('.dev.vars', vars, { flag: 'wx' })
  wroteVars = true
  child = spawn(process.execPath, [...wrangler, 'dev', '--config', 'wrangler.jsonc', '--local', '--test-scheduled', '--port', String(port), '--persist-to', state],
    { detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += String(chunk) })
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error('server terminated')
    try { if ((await call('/api/bootstrap')).status === 200) break } catch { /* waiting for startup */ }
    await delay(500)
  }

  // Access: no token, bad token, and cross-origin writes are all refused.
  assert.equal((await fetch(`${origin}/api/bootstrap`)).status, 401)
  assert.equal((await call('/api/bootstrap', 'GET', undefined, { 'CF-Access-Jwt-Assertion': 'invalid' })).status, 401)
  assert.equal((await call('/api/clients', 'POST', { business_name: 'X', business_shortname: 'x' }, { Origin: 'https://example.net' })).status, 403)
  const boot = await json('/api/bootstrap')
  assert.deepEqual(Object.keys(boot).sort(), ['cards', 'clients', 'contacts', 'incorporation', 'lists', 'months', 'products', 'projects', 'syncs'])
  console.info('Access and bootstrap passed')

  // The socket: refused without a token or from a foreign origin, accepted with both, answers pings.
  await assert.rejects(connect({ Origin: origin }).opened, /refused/)
  await assert.rejects(connect({ ...headers, Origin: 'https://example.net' }).opened, /refused/)
  const tab = connect()
  await tab.opened
  const other = connect()
  await other.opened
  tab.socket.send('ping')
  await tab.next(() => false, 300).catch(() => {})
  assert.ok(tab.received.includes('pong'), 'ping is answered')
  tab.received.length = 0
  console.info('WebSocket connect, refusal and ping passed')

  // Writes go over HTTP; every tab hears about them.
  const { row: client } = await json('/api/clients', 'POST', { business_name: 'Smoke Ltd', business_shortname: 'Smoke Ltd' }, 200)
  assert.equal(client.business_shortname, 'smoke-ltd')
  assert.equal(client.version, 1)
  const clientEvent = await tab.next(event => event.type === 'client.upserted' && event.data.id === client.id)
  assert.equal(clientEvent.data.business_name, 'Smoke Ltd')
  await other.next(event => event.type === 'client.upserted' && event.data.id === client.id)
  assert.equal((await call('/api/clients', 'POST', { business_name: 'Dupe', business_shortname: 'smoke-ltd' })).status, 409)

  const { row: project } = await json('/api/projects', 'POST', { client_id: client.id, name: 'Site', status: 'On-Going', php: '' })
  assert.equal(project.php, null)
  assert.equal((await call('/api/projects', 'POST', { client_id: client.id, name: 'Bad', status: 'Live' })).status, 400)
  const first = await json(`/api/projects/${project.id}/lists`, 'POST', { title: 'To do' })
  const second = await json(`/api/projects/${project.id}/lists`, 'POST', { title: 'Done' })
  await tab.next(event => event.type === 'list.upserted' && event.data.id === second.row.id)
  const { row: card } = await json(`/api/lists/${first.row.id}/cards`, 'POST', { title: 'Card', description: '<p>Hello</p>', due_date: '2026-05-04' })
  const { row: card2 } = await json(`/api/lists/${first.row.id}/cards`, 'POST', { title: 'Second' })
  assert.ok(card.position < card2.position)
  assert.equal((await call(`/api/lists/${first.row.id}/cards`, 'POST', { title: 'Pic', description: '<img src="data:image/png;base64,AAAA">' })).status, 400)

  // Edits carry the version they were based on. A stale edit is a 409 with the current row.
  const edited = await json(`/api/cards/${card.id}`, 'PATCH', { version: 1, title: 'Renamed' })
  assert.equal(edited.row.version, 2)
  const edit = await tab.next(event => event.type === 'card.upserted' && event.data.id === card.id && event.data.version === 2)
  assert.equal(edit.data.title, 'Renamed')
  const stale = await call(`/api/cards/${card.id}`, 'PATCH', { version: 1, title: 'Lost' })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).data.current.title, 'Renamed')

  // Moves put a card after a neighbour in another list, and archiving clears due dates.
  const moved = await json(`/api/cards/${card2.id}/move`, 'POST', { listId: second.row.id, previousId: null })
  assert.equal(moved.row.list_id, second.row.id)
  await other.next(event => event.type === 'card.upserted' && event.data.id === card2.id && event.data.list_id === second.row.id)
  const archived = await json(`/api/lists/${first.row.id}`, 'PATCH', { version: 1, archived: true })
  assert.equal(archived.cards[0].due_date, null)
  await tab.next(event => event.type === 'card.upserted' && event.data.id === card.id && event.data.due_date === null)
  await json(`/api/lists/${second.row.id}`, 'DELETE')
  await other.next(event => event.type === 'list.deleted' && event.data === undefined && event.id === second.row.id)

  const product = await json('/api/products', 'POST', { name: 'Care', type: 'Yearly', price: 120 })
  assert.equal(product.row.price, '120.00')
  const after = await json('/api/bootstrap')
  assert.ok(after.cards.some(row => row.id === card.id) && !after.cards.some(row => row.id === card2.id))
  assert.deepEqual((await json(`/api/projects/${project.id}/transactions`)).rows, [])
  console.info('Writes, events, conflicts, moves and deletes passed')

  // Jobs need Pandle credentials, which this run does not have.
  for (const name of ['monthly-stats', 'project-profit-loss']) assert.equal((await call(`/api/jobs/${name}`, 'POST')).status, 502)
  // Images are uploaded to Cloudflare Images. Local runs have no hosted-images service, so only the refusals are checked here.
  assert.equal((await call('/api/images', 'POST', undefined)).status, 400)
  const cron = await fetch(`${origin}/cdn-cgi/handler/scheduled?cron=0+0+*+*+*`)
  assert.equal(cron.status, 200)
  await delay(500)
  assert.match(output, /Scheduled D1 probe passed/)
  console.info('Jobs, uploads and scheduled event passed')
} catch (error) {
  console.error(output.slice(-2500).replace(/eyJ[\w.-]+/g, '[redacted]'))
  throw error
} finally {
  for (const socket of sockets) socket.close()
  if (child?.pid && child.exitCode === null) {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  }
  if (wroteVars && readFileSync('.dev.vars', 'utf8') === vars) unlinkSync('.dev.vars')
}
