import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { authorize, createHandler } from './index.mjs'

const origin = 'https://bos.galexia.agency'
const env = {
  PANDLE_USERNAME: 'test@example.com',
  PANDLE_PASSWORD: 'test-secret',
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: 'test-key',
  CLOUDINARY_API_SECRET: 'image-secret',
  ASSETS: { fetch: async () => new Response('<html>BOS</html>', { headers: { 'Content-Type': 'text/html' } }) }
}
const request = (name, body, method = 'POST', headers = {}) => new Request(`${origin}/.netlify/functions/${name}`, {
  method, headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
  ...(['GET', 'OPTIONS'].includes(method) ? {} : { body: JSON.stringify(body) })
})
const handler = options => createHandler({ authenticate: async () => true, ...options })

test('Access is required before serving private assets or functions', async () => {
  const app = createHandler()
  assert.equal(await authorize(new Request(origin), {}), false)
  assert.equal((await app.fetch(new Request(origin), env)).status, 401)
  assert.equal((await app.fetch(request('upload-image', { file: 'data:image/png;base64,test' }), env)).status, 401)
  assert.equal((await app.fetch(new Request(origin, { headers: { 'Cf-Access-Jwt-Assertion': 'forged' } }), {
    ...env, ACCESS_AUD: 'aud', ACCESS_TEAM_DOMAIN: 'galexia.cloudflareaccess.com'
  })).status, 401)
})

test('deep links serve assets with the existing security headers and revalidation', async () => {
  const app = handler()
  const response = await app.fetch(new Request(`${origin}/client/example`), env)
  assert.equal(await response.text(), '<html>BOS</html>')
  assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN')
  assert.equal(response.headers.get('X-BOS-Hosting'), 'cloudflare')
  assert.equal(response.headers.get('Cache-Control'), 'private, no-cache')
  assert.equal((await app.fetch(new Request(`${origin}/sw.js`), env)).headers.get('Cache-Control'), 'private, no-cache')
  assert.match((await app.fetch(new Request(`${origin}/_nuxt/hash.js`), env)).headers.get('Cache-Control'), /immutable/)
  const redirect = await app.fetch(new Request(`${origin}/index.html?standalone=true`), env)
  assert.equal(redirect.status, 301)
  assert.equal(redirect.headers.get('Location'), '/?standalone=true')
})

test('unknown functions, unsupported methods, invalid JSON and foreign origins fail without upstream requests', async () => {
  const app = handler({ fetcher: () => { throw new Error('Unexpected upstream request') } })
  assert.equal((await app.fetch(request('missing', {}), env)).status, 404)
  assert.equal((await app.fetch(request('upload-image', {}, 'GET'), env)).status, 405)
  assert.equal((await app.fetch(new Request(`${origin}/.netlify/functions/upload-image`, { method: 'POST', body: '{' }), env)).status, 400)
  assert.equal((await app.fetch(request('upload-image', {}, 'POST', { Origin: 'https://other.example' }), env)).status, 403)
  assert.equal((await app.fetch(request('pandle_request', {}, 'OPTIONS'), env)).status, 204)
  assert.equal((await app.fetch(request('pandle_request', null), env)).status, 400)
  assert.equal((await app.fetch(request('pandle_request', { type: 'GET', url: '/companies/1/../../auth/sign_in' }), env)).status, 400)
})

test('Pandle preserves GET, POST and PATCH requests and per-request authentication', async () => {
  for (const method of ['GET', 'POST', 'PATCH']) {
    const calls = []
    const app = handler({ fetcher: async (url, options) => {
      calls.push({ url, ...options })
      return url.endsWith('/auth/sign_in')
        ? Response.json({}, { headers: { 'access-token': 'token', client: 'client', uid: 'uid' } })
        : Response.json({ data: { id: 123 } })
    } })
    const response = await app.fetch(request('pandle_request', { type: method, url: '/companies/46972/customers', body: { customer: { name: 'Test' } } }, method === 'PATCH' ? 'PATCH' : 'POST'), env)
    assert.deepEqual(await response.json(), { data: { id: 123 } })
    assert.equal(calls[1].method, method)
    assert.equal(calls[1].headers['access-token'], 'token')
    assert.equal(calls[1].body, method === 'GET' ? undefined : JSON.stringify({ customer: { name: 'Test' } }))
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  }
})

test('Cloudinary uploads use the same BOS folder and signature as the SDK', async () => {
  const app = handler({ fetcher: async (url, { body }) => {
    assert.equal(url, 'https://api.cloudinary.com/v1_1/test-cloud/image/upload')
    assert.equal(body.get('file'), 'data:image/png;base64,abc')
    assert.equal(body.get('folder'), 'BOS')
    assert.equal(body.get('signature'), createHash('sha1').update(`folder=BOS&timestamp=${body.get('timestamp')}image-secret`).digest('hex'))
    return Response.json({ url: 'https://res.cloudinary.com/test-cloud/image/upload/BOS/test.png' })
  } })
  const response = await app.fetch(request('upload-image', { file: 'data:image/png;base64,abc' }), env)
  assert.equal((await response.json()).url, 'https://res.cloudinary.com/test-cloud/image/upload/BOS/test.png')
})

test('Cloudinary deletion preserves BOS public IDs and rejects other images', async () => {
  const app = handler({ fetcher: async (url, { body }) => {
    assert.equal(url, 'https://api.cloudinary.com/v1_1/test-cloud/image/destroy')
    assert.equal(body.get('public_id'), 'BOS/test_123')
    assert.equal(body.get('signature'), createHash('sha1').update(`public_id=BOS/test_123&timestamp=${body.get('timestamp')}image-secret`).digest('hex'))
    return Response.json({ result: 'ok' })
  } })
  const response = await app.fetch(request('delete-image', { file: 'http://res.cloudinary.com/test-cloud/image/upload/v123/BOS/test_123.png' }), env)
  assert.deepEqual(await response.json(), { result: 'ok' })
  for (const file of ['https://example.com/BOS/test.png', 'https://res.cloudinary.com/test-cloud/image/upload/other/test.png']) {
    assert.equal((await app.fetch(request('delete-image', { file }), env)).status, 400)
  }
})

test('upstream failures preserve response status without leaking credentials', async () => {
  let app = handler({ fetcher: async () => Response.json({ error: { message: 'Invalid image' } }, { status: 400 }) })
  const response = await app.fetch(request('upload-image', { file: 'bad' }), env)
  assert.equal(response.status, 400)
  app = handler({ fetcher: () => { throw new Error('image-secret') } })
  const failed = await app.fetch(request('upload-image', { file: 'bad' }), env)
  assert.equal(failed.status, 502)
  assert.doesNotMatch(await failed.text(), /image-secret/)
  assert.equal((await handler().fetch(request('upload-image', { file: 'bad' }), {})).status, 503)
})
