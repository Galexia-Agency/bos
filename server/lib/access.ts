// Cloudflare Access verification, shared by the HTTP middleware and the WebSocket upgrade in worker/index.ts.
// Keep this file free of h3 so the Worker entry can import it.
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'jose'

export interface AccessEnv {
  BOS_ENV: string
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  ALLOWED_ORIGINS?: string
  LOCAL_PUBLIC_JWK?: string
}

const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export async function verifyAccess(token: string | null | undefined, env: AccessEnv) {
  if (!token || !env.ACCESS_AUD || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN)) return false
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`
  try {
    if (!keys.has(issuer)) keys.set(issuer, createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)))
    const jwks = env.BOS_ENV === 'local' && env.LOCAL_PUBLIC_JWK
      ? createLocalJWKSet({ keys: [JSON.parse(env.LOCAL_PUBLIC_JWK)] })
      : keys.get(issuer)!
    await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['exp', 'sub'] })

    return true
  } catch {
    return false
  }
}

/** A browser request is same-origin, or comes from an explicitly allowed development origin. */
export function originAllowed(origin: string | null, requestOrigin: string, env: AccessEnv) {
  if (!origin || origin === 'null') return false

  return origin === requestOrigin || (env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).includes(origin)
}

export function cookie(header: string | null, name: string) {
  return header?.split(';').map(part => part.trim().split('=')).find(([key]) => key === name)?.[1] ?? null
}
