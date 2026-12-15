// Opens the built app in a normal browser, with sample data. Needs `pnpm build` first.
//   node scripts/preview.mjs [--seed] [--port 8800]
// Cloudflare Access adds an identity header in production; a browser cannot, so this runs the Worker locally with a
// generated signing key and puts a small proxy in front that adds the header (to the WebSocket upgrade too).
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, unlinkSync, readFileSync } from 'node:fs'
import http from 'node:http'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'

const seed = process.argv.includes('--seed')
const outer = Number(process.argv[process.argv.indexOf('--port') + 1]) || 8800
const inner = outer + 1
const state = '.wrangler/preview'
const upstream = `http://127.0.0.1:${inner}`
const { publicKey, privateKey } = await generateKeyPair('RS256')
const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('preview')
  .setIssuer('https://test.cloudflareaccess.com').setAudience('bos-preview').setExpirationTime('12h').sign(privateKey)
const vars = `LOCAL_PUBLIC_JWK='${JSON.stringify(await exportJWK(publicKey))}'
ACCESS_AUD=bos-preview
ACCESS_TEAM_DOMAIN=test.cloudflareaccess.com
ALLOWED_ORIGINS=${upstream}
WRITE_ENABLED=true
PANDLE_COMPANY_INCORPORATION=2021-04-01
`
const wrangler = ['node_modules/wrangler/wrangler-dist/cli.js']
const run = (...args) => execFileSync(process.execPath, [...wrangler, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
run('d1', 'migrations', 'apply', 'DB', '--config', 'wrangler.jsonc', '--local', '--persist-to', state)

if (seed) {
  const months = []
  for (let i = 0; i < 20; i++) {
    const date = new Date(Date.UTC(2025, 3 + i, 1))
    const sales = 2500 + ((i * 937) % 4200)
    const expenses = 900 + ((i * 411) % 1800)
    months.push(`('${date.toISOString().slice(0, 10).replaceAll('-', '/')}','${sales}','${expenses}','${sales - expenses}','${sales - expenses - 300}','2026-12-01 00:00:00.000')`)
  }
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  const card = (id, list, title, due, position, description = null) => `('${id}','${list}','${title}',${description ? `'${description}'` : 'NULL'},${due ? `'${due}'` : 'NULL'},0,'${position}',1,'2026-12-01 09:00:00.000','2026-12-10 09:00:00.000')`
  const sql = `
    INSERT OR IGNORE INTO clients (id,business_name,business_shortname,about,source,billing_email,address_line_1,address_town,address_county,address_postcode,address_country,version,created_at,updated_at) VALUES
      (1,'Acme Bakery','acme-bakery','Family bakery with three shops.','Referral','bill@acme.test','1 High Street','Leeds','West Yorkshire','LS1 1AA','United Kingdom',1,'2021-04-01 00:00:00.000','2026-01-01 00:00:00.000'),
      (2,'Northern Fabrics','northern-fabrics','Wholesale fabric supplier.','Google','accounts@nf.test','4 Mill Lane','Bradford','West Yorkshire','BD1 2AB','United Kingdom',1,'2022-02-01 00:00:00.000','2026-01-01 00:00:00.000'),
      (3,'Quiet Client','quiet-client',NULL,'Facebook',NULL,NULL,NULL,NULL,NULL,'United Kingdom',1,'2023-01-01 00:00:00.000','2026-01-01 00:00:00.000');
    INSERT OR IGNORE INTO projects (id,client_id,name,status,hosting,php,project_url,github_url,start_date,enquiry_date,ongoing,bb_revenue,bb_expenses,completion_amount,pandle_id,pandle_income,pandle_expenses,admin,version,created_at,updated_at) VALUES
      (1,1,'Website','On-Going','Digital Ocean','8.3','https://acme.test','https://github.com/example/acme','2023-02-01','2023-01-10',0,'1200.00','150.00','500.00','77','4200.00','-800.00','',1,'2023-01-10 00:00:00.000','2026-01-01 00:00:00.000'),
      (2,1,'Shop','Development','Cloudflare Workers','8.4',NULL,NULL,'2026-09-01','2026-08-01',0,'0.00','0.00','2500.00',NULL,NULL,NULL,'',1,'2026-08-01 00:00:00.000','2026-01-01 00:00:00.000'),
      (3,2,'Brochure site','Hot Lead','Netlify',NULL,NULL,NULL,NULL,'2026-11-20',0,'0.00','0.00','0.00',NULL,NULL,NULL,'',1,'2026-11-20 00:00:00.000','2026-01-01 00:00:00.000');
    INSERT OR IGNORE INTO products (id,name,type,price,version,created_at,updated_at) VALUES (1,'Care plan','Monthly','29.00',1,'2024-01-01 00:00:00.000','2024-01-01 00:00:00.000'),(2,'Logo design','One-off','450.00',1,'2024-01-01 00:00:00.000','2024-01-01 00:00:00.000'),(3,'Domain renewal','Yearly','15.00',1,'2024-01-01 00:00:00.000','2024-01-01 00:00:00.000');
    INSERT OR IGNORE INTO lists (id,project_id,title,archived,position,version,created_at,updated_at) VALUES
      ('l1',1,'To do',0,'a0',1,'2026-01-01 00:00:00.000','2026-01-01 00:00:00.000'),('l2',1,'In progress',0,'a1',1,'2026-01-01 00:00:00.000','2026-01-01 00:00:00.000'),('l3',1,'Done',0,'a2',1,'2026-01-01 00:00:00.000','2026-01-01 00:00:00.000'),
      ('l4',2,'Backlog',0,'a0',1,'2026-01-01 00:00:00.000','2026-01-01 00:00:00.000'),('l5',3,'Ideas',0,'a0',1,'2026-01-01 00:00:00.000','2026-01-01 00:00:00.000');
    INSERT OR IGNORE INTO cards (id,list_id,title,description,due_date,archived,position,version,created_at,updated_at) VALUES
      ${card('c1', 'l1', 'Renew the SSL certificate', day(-3), 'a0', '<p>Check <strong>expiry</strong> on the staging domain too.</p>')},
      ${card('c2', 'l1', 'https://acme.test/menu Fix the menu page', day(2), 'a1')},
      ${card('c3', 'l1', 'Send the new invoice', day(9), 'a2')},
      ${card('c4', 'l2', 'Update opening hours', null, 'a0', '<ul><li>Saturday 9 to 4</li></ul>')},
      ${card('c5', 'l3', 'Launch the site', null, 'a0')},
      ${card('c6', 'l4', 'Online ordering', day(20), 'a0')},
      ${card('c7', 'l5', 'Sample ranges page', day(-10), 'a0')};
    INSERT OR IGNORE INTO pandleDashboard (month,sales,expenses,profit_loss,cash_flow,updated_at) VALUES ${months.join(',')};
    INSERT OR IGNORE INTO pandle_transactions (project_id,kind,transaction_id,date,type,amount,raw) VALUES
      (1,'income','1','2025/06/12','Invoice','1500.00','{}'),(1,'income','2','2025/09/03','Invoice','1800.00','{}'),(1,'income','3','2025/09/20','BankPayment','100.00','{}'),(1,'income','4','2026/01/15','Invoice','1000.00','{}'),
      (1,'expense','5','2025/06/20','Bill','300.00','{}'),(1,'expense','6','2025/09/10','Bill','350.00','{}'),(1,'expense','7','2026/01/18','Bill','150.00','{}');
  `
  writeFileSync('.private-preview-seed.sql', sql)
  try {
    run('d1', 'execute', 'DB', '--config', 'wrangler.jsonc', '--local', '--persist-to', state, '--file', '.private-preview-seed.sql')
  } finally {
    unlinkSync('.private-preview-seed.sql')
  }
}

writeFileSync('.dev.vars', vars, { flag: 'wx' })
const child = spawn(process.execPath, [...wrangler, 'dev', '--config', 'wrangler.jsonc', '--local', '--test-scheduled', '--port', String(inner), '--persist-to', state],
  { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
let output = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += String(chunk) })

const headers = headers => ({ ...headers, host: `127.0.0.1:${inner}`, ...(headers.origin ? { origin: upstream } : {}), 'cf-access-jwt-assertion': token })
const proxy = http.createServer((request, response) => {
  const forward = http.request({ host: '127.0.0.1', port: inner, method: request.method, path: request.url, headers: headers(request.headers) }, reply => {
    response.writeHead(reply.statusCode, reply.headers)
    reply.pipe(response)
  })
  forward.on('error', () => { response.writeHead(502).end('Worker is not ready yet') })
  request.pipe(forward)
})
proxy.on('upgrade', (request, socket, head) => {
  const forward = http.request({ host: '127.0.0.1', port: inner, method: request.method, path: request.url, headers: headers(request.headers) })
  forward.on('upgrade', (reply, remote, remoteHead) => {
    socket.write(`HTTP/1.1 ${reply.statusCode} ${reply.statusMessage}\r\n${Object.entries(reply.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`)
    if (remoteHead.length) socket.write(remoteHead)
    remote.pipe(socket)
    socket.pipe(remote)
    remote.on('close', () => socket.destroy())
    socket.on('close', () => remote.destroy())
  })
  forward.on('error', () => socket.destroy())
  forward.end(head)
})
proxy.listen(outer, '127.0.0.1', () => console.info(`BOS preview: http://localhost:${outer}`))

function stop() {
  proxy.close()
  if (child.pid && child.exitCode === null) {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  }
  if (readFileSync('.dev.vars', 'utf8') === vars) unlinkSync('.dev.vars')
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', code => { if (code) console.error(output.slice(-1500).replace(/eyJ[\w.-]+/g, '[redacted]')) })
