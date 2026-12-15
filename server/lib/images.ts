// Pictures in card descriptions. They are uploaded first and referenced by URL, never embedded.
// Images are private: they are only served through this app, so they sit behind Cloudflare Access.
import { eq, inArray, like, lt, sql } from 'drizzle-orm'
import { createError } from 'h3'
import { cards, images } from '../../shared/db/schema'
import type { Db } from './db'
import type { Bindings } from './env'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const imageUrl = (id: string) => `/api/images/${id}`
const stamp = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, -1)

/** The real type of an image, from its first bytes. The client's claim is never trusted. */
export function sniff(bytes: Uint8Array) {
  const at = (offset: number, ...values: number[]) => values.every((value, index) => bytes[offset + index] === value)
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'

  return null
}

export const validImageId = (id: string) => /^[\w-]{1,100}$/.test(id)

export async function storeImage(db: Db, env: Pick<Bindings, 'IMAGES'>, data: ArrayBuffer, filename?: string, now = Date.now()) {
  if (!data.byteLength) throw createError({ statusCode: 400, statusMessage: 'Empty upload' })
  if (data.byteLength > MAX_IMAGE_BYTES) throw createError({ statusCode: 413, statusMessage: 'Images must be 10 MB or smaller' })
  if (!sniff(new Uint8Array(data, 0, Math.min(data.byteLength, 16)))) throw createError({ statusCode: 415, statusMessage: 'Upload a PNG, JPEG, GIF or WebP image' })
  const meta = await env.IMAGES.hosted.upload(data, { requireSignedURLs: true, filename: filename?.slice(0, 200) })
  await db.insert(images).values({ id: meta.id, source_url: null, created_at: stamp(now), last_referenced_at: stamp(now) })

  return { id: meta.id, url: imageUrl(meta.id) }
}

export async function loadImage(env: Pick<Bindings, 'IMAGES'>, id: string) {
  if (!validImageId(id)) return null
  const stream = await env.IMAGES.hosted.image(id).bytes()
  if (!stream) return null
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  const type = sniff(bytes)

  return type ? { bytes, type } : null
}

/** Image ids that card descriptions point at. */
export const referencedImages = (descriptions: (string | null)[]) =>
  new Set(descriptions.flatMap(text => [...(text ?? '').matchAll(/\/api\/images\/([\w-]+)/g)].map(match => match[1]!)))

/**
 * Deletes uploads that no card has referenced for a week. An upload that is abandoned (the card was never saved, or the
 * picture was removed) goes; one in use is kept and has its reference date refreshed.
 */
export async function cleanupImages(db: Db, env: Pick<Bindings, 'IMAGES'>, now = Date.now(), graceDays = 7) {
  const used = referencedImages((await db.select({ text: cards.description }).from(cards).where(like(cards.description, '%/api/images/%'))).map(row => row.text))
  const ids = [...used]
  for (let i = 0; i < ids.length; i += 50) {
    await db.update(images).set({ last_referenced_at: stamp(now) }).where(inArray(images.id, ids.slice(i, i + 50)))
  }
  const cutoff = stamp(now - graceDays * 86400000)
  const stale = (await db.select({ id: images.id }).from(images).where(lt(sql`coalesce(${images.last_referenced_at}, ${images.created_at})`, cutoff)))
    .map(row => row.id).filter(id => !used.has(id))
  let deleted = 0
  for (const id of stale) {
    // Cloudflare Images binding, not a SQL delete.
    // eslint-disable-next-line drizzle/enforce-delete-with-where
    await env.IMAGES.hosted.image(id).delete()
    await db.delete(images).where(eq(images.id, id))
    deleted++
  }

  return { referenced: used.size, deleted }
}
