import { getRouterParam, send, setHeader } from 'h3'
import { bindings } from '../../lib/env'
import { notFound } from '../../lib/http'
import { loadImage } from '../../lib/images'

export default defineEventHandler(async event => {
  const image = await loadImage(bindings(event), getRouterParam(event, 'id') ?? '')
  if (!image) throw notFound('Image')
  setHeader(event, 'Cache-Control', 'private, max-age=31536000, immutable')
  setHeader(event, 'Content-Security-Policy', 'default-src \'none\'')

  return send(event, image.bytes, image.type)
})
