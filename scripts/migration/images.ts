// Copies the Cloudinary pictures in card descriptions into Cloudflare Images and rewrites the links.
// The planning and rewriting are pure; downloading and uploading take an injectable fetch so they can be tested.
import { sniff, imageUrl } from '../../server/lib/images'
import { insert, literal } from './convert'

const CLOUDINARY = /https:\/\/res\.cloudinary\.com\/[^"'\s)<>]+/g

export interface CardText { id: string, description: string | null }

/** Every distinct Cloudinary URL used by the cards. */
export function cloudinaryUrls(cards: CardText[]) {
  return [...new Set(cards.flatMap(card => card.description?.match(CLOUDINARY) ?? []))]
}

/** Swaps each mapped URL for its new address. Unmapped URLs are left alone and reported by the caller. */
export function rewriteDescription(description: string, mapping: Map<string, string>) {
  return description.replace(CLOUDINARY, url => mapping.has(url) ? imageUrl(mapping.get(url)!) : url)
}

export interface Uploader {
  fetch: typeof fetch
  accountId: string
  token: string
}

/** Downloads one image and uploads it as a private Cloudflare Image. Returns the new image id. */
export async function copyImage(url: string, { fetch, accountId, token }: Uploader) {
  const download = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!download.ok) throw new Error(`Download failed (${download.status})`)
  const bytes = new Uint8Array(await download.arrayBuffer())
  if (!sniff(bytes)) throw new Error('Not a PNG, JPEG, GIF or WebP image')
  if (bytes.length > 10 * 1024 * 1024) throw new Error('Larger than 10 MB')
  const form = new FormData()
  form.set('file', new Blob([bytes]), new URL(url).pathname.split('/').at(-1) ?? 'image')
  form.set('requireSignedURLs', 'true')
  form.set('metadata', JSON.stringify({ source: 'cloudinary' }))
  const upload = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/images/v1`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(60000)
  })
  const body = await upload.json() as { success?: boolean, result?: { id?: string } }
  if (!upload.ok || !body.success || !body.result?.id) throw new Error(`Upload failed (${upload.status})`)

  return body.result.id
}

export interface CopyResult {
  mapping: Map<string, string>
  failed: { url: string, reason: string }[]
  statements: string[]
}

/** Copies every URL not already copied and builds the SQL that records the images and rewrites the cards. */
export async function copyAll(cards: CardText[], alreadyCopied: Map<string, string>, uploader: Uploader, now = new Date()): Promise<CopyResult> {
  const mapping = new Map(alreadyCopied)
  const failed: CopyResult['failed'] = []
  const stamp = now.toISOString().replace('T', ' ').slice(0, -1)
  const statements: string[] = []
  for (const url of cloudinaryUrls(cards)) {
    if (mapping.has(url)) continue
    try {
      const id = await copyImage(url, uploader)
      mapping.set(url, id)
      statements.push(insert('images', { id, source_url: url, created_at: stamp, last_referenced_at: stamp }))
    } catch (error) {
      failed.push({ url, reason: error instanceof Error ? error.message : 'unknown' })
    }
  }
  for (const card of cards) {
    if (!card.description) continue
    const rewritten = rewriteDescription(card.description, mapping)
    if (rewritten === card.description) continue
    const statement = `UPDATE cards SET description=${literal(rewritten)}, version=version+1 WHERE id=${literal(card.id)};`
    if (Buffer.byteLength(statement) > 99000) throw new Error(`Card ${card.id} is too large to rewrite in one statement`)
    statements.push(statement)
  }

  return { mapping, failed, statements }
}
