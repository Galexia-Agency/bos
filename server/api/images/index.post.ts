import { createError, getHeader, readRawBody } from 'h3'
import { useDb } from '../../lib/db'
import { bindings } from '../../lib/env'
import { MAX_IMAGE_BYTES, storeImage } from '../../lib/images'

/** The image is the raw request body. It is uploaded to Cloudflare Images and referenced by URL from then on. */
export default defineEventHandler(async event => {
  if (Number(getHeader(event, 'content-length') ?? 0) > MAX_IMAGE_BYTES) throw createError({ statusCode: 413, statusMessage: 'Images must be 10 MB or smaller' })
  const raw = await readRawBody(event, false)
  if (!raw) throw createError({ statusCode: 400, statusMessage: 'Empty upload' })
  const data = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer

  return storeImage(useDb(bindings(event)), bindings(event), data, getHeader(event, 'x-filename') ?? undefined)
})
