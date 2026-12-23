import { createError, defineEventHandler, getHeader, getRequestURL, getRouterParam, sendRedirect, type H3Event } from 'h3'
import { LANDING_MEDIA_AVAILABLE } from '~~/lib/marketing/site'
import { parseSingleByteRange } from '~~/lib/http/singleByteRange'

// Workers Static Assets answer a Range request with the whole file (200, no Accept-Ranges), so a browser cannot seek
// in a public video and Safari may refuse to play it. The landing videos are served here with byte ranges instead,
// Cloudflare's documented pattern: read the asset through the ASSETS binding and return 206 with the requested bytes.
const VIDEOS: Record<string, string> = {
  'a-year-ago-today.mp4': '/landing/film/a-year-ago-today.mp4',
  'begin.mp4': '/landing/begin.mp4',
  'keep.mp4': '/landing/keep.mp4'
}

type AssetsBinding = { fetch: (input: string) => Promise<Response> }

async function readVideo(event: H3Event, path: string) {
  if (import.meta.dev) {
    const { readFile } = await import('node:fs/promises')
    const bytes = await readFile(`${process.cwd()}/public${path}`).catch(() => null)
    if (!bytes) throw createError({ statusCode: 404, statusMessage: 'Not found' })
    return { bytes: new Uint8Array(bytes), etag: null }
  }
  // Nitro hands the Worker env to requests as event.context._platform.cloudflare.env (as burstRateLimit reads it).
  type Env = { ASSETS?: AssetsBinding }
  const context = event.context as { _platform?: { cloudflare?: { env?: Env } }; cloudflare?: { env?: Env } }
  const assets = (context._platform?.cloudflare?.env ?? context.cloudflare?.env
    ?? (globalThis as { __env__?: Env }).__env__)?.ASSETS
  if (!assets) return null
  const response = await assets.fetch(new URL(path, getRequestURL(event)).toString())
  const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (!response.ok || contentType !== 'video/mp4') throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { bytes: new Uint8Array(await response.arrayBuffer()), etag: response.headers.get('etag') }
}

async function serveLandingVideo(event: H3Event, landingMediaAvailable: boolean) {
  const name = getRouterParam(event, 'name') ?? ''
  // Own keys only: an inherited name such as `constructor` must be a 404, never an asset lookup.
  const path = Object.hasOwn(VIDEOS, name) ? VIDEOS[name] : undefined
  if (!path) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const video = await readVideo(event, path)
  // Without the binding a media-enabled build can still serve its static MP4.
  if (!video) {
    if (!landingMediaAvailable) throw createError({ statusCode: 404, statusMessage: 'Not found' })
    return sendRedirect(event, path, 302)
  }

  const total = video.bytes.byteLength
  const headers = new Headers({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600' })
  if (video.etag) headers.set('ETag', video.etag)
  // A range applies only to the copy the client already holds (If-Range); an unparsable range gets the whole file.
  const ifRange = getHeader(event, 'if-range')
  const range = ifRange && ifRange !== video.etag ? '' : String(getHeader(event, 'range') || '')
  if (!range && video.etag && getHeader(event, 'if-none-match')?.split(',').some(tag => tag.trim() === video.etag)) {
    return new Response(null, { status: 304, headers })
  }
  const parsed = parseSingleByteRange(range, total) ?? parseSingleByteRange('', total)!
  if ('unsatisfiable' in parsed) {
    headers.set('Content-Range', `bytes */${total}`)
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Length', String(parsed.end - parsed.start + 1))
  if (parsed.partial) headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${total}`)
  const body = event.method === 'HEAD' ? null : video.bytes.slice(parsed.start, parsed.end + 1)
  return new Response(body, { status: parsed.partial ? 206 : 200, headers })
}

export function createLandingVideoHandler(landingMediaAvailable: boolean) {
  return defineEventHandler(event => serveLandingVideo(event, landingMediaAvailable))
}

export default createLandingVideoHandler(LANDING_MEDIA_AVAILABLE)
