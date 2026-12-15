import { createRemoteJWKSet, jwtVerify } from 'jose'

const keySets = new Map()
const encoder = new TextEncoder()
const functionPrefix = '/.netlify/functions/'
const securityHeaders = {
  'X-Frame-Options': 'SAMEORIGIN',
  'X-XSS-Protection': '1; mode=block',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': 'upgrade-insecure-requests',
  'X-BOS-Hosting': 'cloudflare'
}

export async function authorize(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token || !env.ACCESS_AUD || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN || '')) return false
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`
  if (!keySets.has(issuer)) keySets.set(issuer, createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)))
  try {
    await jwtVerify(token, keySets.get(issuer), {
      issuer,
      audience: env.ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub']
    })
    return true
  } catch {
    return false
  }
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...securityHeaders, 'Cache-Control': 'private, no-store', ...headers } })
}

async function upstreamJson(response) {
  // Only return upstream response data, never request headers or secret-bearing errors.
  const text = await response.text()
  let data
  try { data = JSON.parse(text) } catch { data = { error: 'Invalid upstream response' } }
  return json(data, response.status)
}

async function pandle(data, env, fetcher) {
  if (!['GET', 'POST', 'PATCH'].includes(data.type) || typeof data.url !== 'string') return json({ error: 'Invalid Pandle request' }, 400)
  if (!/^\/companies\/\d+\//.test(data.url) || data.url.includes('..') || data.url.includes('\\')) return json({ error: 'Invalid Pandle path' }, 400)
  if (!env.PANDLE_USERNAME || !env.PANDLE_PASSWORD) return json({ error: 'Pandle is not configured' }, 503)
  const session = await fetcher('https://my.pandle.com/api/v1/auth/sign_in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: env.PANDLE_USERNAME, password: env.PANDLE_PASSWORD }),
    redirect: 'error'
  })
  if (!session.ok) return json({ error: 'Pandle authentication failed' }, 502)
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' }
  for (const name of ['access-token', 'client', 'uid']) {
    const value = session.headers.get(name)
    if (!value) return json({ error: 'Pandle authentication failed' }, 502)
    headers[name] = value
  }
  const response = await fetcher(`https://my.pandle.com/api/v1${data.url}`, {
    method: data.type,
    headers,
    ...(data.type === 'GET' ? {} : { body: JSON.stringify(data.body) }),
    redirect: 'error'
  })
  return upstreamJson(response)
}

async function cloudinary(data, env, fetcher, remove) {
  if (typeof data.file !== 'string' || !data.file) return json({ error: 'Missing image' }, 400)
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) return json({ error: 'Cloudinary is not configured' }, 503)
  const params = { timestamp: String(Math.floor(Date.now() / 1000)) }
  if (remove) {
    let image
    try { image = new URL(data.file) } catch { return json({ error: 'Invalid image URL' }, 400) }
    const prefix = `/${env.CLOUDINARY_CLOUD_NAME}/image/upload/`
    const id = image.pathname.match(/\/BOS\/([\w-]+)\.\w+$/)?.[1]
    if (!['http:', 'https:'].includes(image.protocol) || image.hostname !== 'res.cloudinary.com' || !image.pathname.startsWith(prefix) || !id) return json({ error: 'Invalid BOS image' }, 400)
    params.public_id = `BOS/${id}`
  } else {
    params.folder = 'BOS'
  }
  const signed = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('&') + env.CLOUDINARY_API_SECRET
  const digest = await crypto.subtle.digest('SHA-1', encoder.encode(signed))
  const signature = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('')
  const form = new FormData()
  for (const [key, value] of Object.entries(params)) form.set(key, value)
  form.set('api_key', env.CLOUDINARY_API_KEY)
  form.set('signature', signature)
  if (!remove) form.set('file', data.file)
  return upstreamJson(await fetcher(`https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/image/${remove ? 'destroy' : 'upload'}`, {
    method: 'POST', body: form, redirect: 'error'
  }))
}

export function createHandler({ authenticate = authorize, fetcher = fetch } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url)
      if (!await authenticate(request, env)) return json({ error: 'Authentication required' }, 401)
      if (url.pathname.startsWith(functionPrefix)) {
        const name = url.pathname.slice(functionPrefix.length)
        if (!['pandle_request', 'upload-image', 'delete-image'].includes(name)) return json({ error: 'Not found' }, 404)
        const methods = name === 'pandle_request' ? ['POST', 'PATCH'] : ['POST']
        const allow = [...methods, 'OPTIONS'].join(', ')
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...securityHeaders, Allow: allow, 'Cache-Control': 'private, no-store' } })
        if (!methods.includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: allow })
        const origin = request.headers.get('Origin')
        if (origin && origin !== url.origin) return json({ error: 'Origin denied' }, 403)
        let data
        try { data = await request.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'Invalid request' }, 400)
        try {
          return name === 'pandle_request'
            ? await pandle(data, env, fetcher)
            : await cloudinary(data, env, fetcher, name === 'delete-image')
        } catch {
          return json({ error: 'Upstream service unavailable' }, 502)
        }
      }
      if (url.pathname.startsWith('/.netlify/')) return json({ error: 'Not found' }, 404)
      if (url.pathname === '/index.html') return new Response(null, { status: 301, headers: { ...securityHeaders, Location: `/${url.search}` } })
      const asset = await env.ASSETS.fetch(request)
      const response = new Response(asset.body, asset)
      for (const [name, value] of Object.entries(securityHeaders)) response.headers.set(name, value)
      response.headers.set('Cache-Control', url.pathname.startsWith('/_nuxt/') && asset.ok
        ? 'public, max-age=31536000, immutable'
        : 'private, no-cache')
      return response
    }
  }
}

export default createHandler()
