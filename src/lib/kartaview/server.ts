// Server-only: fixed upstream host, timeout, quota handling, caching, validation.
// Import only from route handlers.

const BASE = 'https://api.kartaview.org/2.0/photo/'
const TTL_MS = 60_000

export class KartaError extends Error {
  constructor(public code: 'RATE_LIMIT' | 'UPSTREAM' | 'BAD_PAYLOAD', public retryAfter?: number) {
    super(code)
  }
}

const cache = new Map<string, { at: number; data: unknown[]; hasMore: boolean }>()
const inflight = new Map<string, Promise<{ data: unknown[]; hasMore: boolean }>>()
let pausedUntil = 0

export async function getPhotos(params: Record<string, string>) {
  const key = JSON.stringify(Object.entries(params).sort())
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return { data: hit.data, hasMore: hit.hasMore }
  if (Date.now() < pausedUntil) throw new KartaError('RATE_LIMIT', Math.ceil((pausedUntil - Date.now()) / 1000))
  const pending = inflight.get(key)
  if (pending) return pending

  const p = (async () => {
    const url = new URL(BASE)
    url.search = new URLSearchParams(params).toString()
    let response: Response
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
    } catch {
      throw new KartaError('UPSTREAM')
    }
    if (response.status === 429) {
      const ra = Number(response.headers.get('retry-after'))
      const wait = Number.isFinite(ra) && ra > 0 ? ra : 60
      pausedUntil = Date.now() + wait * 1000
      throw new KartaError('RATE_LIMIT', wait)
    }
    if (!response.ok) throw new KartaError('UPSTREAM')
    const payload = (await response.json().catch(() => null)) as any
    const data = payload?.result?.data
    if (payload?.status?.httpCode !== 200 || !Array.isArray(data)) throw new KartaError('BAD_PAYLOAD')
    const out = { data: data as unknown[], hasMore: payload.result.hasMoreData === true }
    cache.set(key, { at: Date.now(), ...out })
    if (cache.size > 200) cache.delete(cache.keys().next().value as string)
    return out
  })().finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

// Minimal per-client sliding-window limiter for our own endpoints.
const hits = new Map<string, number[]>()
export function limited(req: Request, max = 40, windowMs = 60_000) {
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim()
  const now = Date.now()
  const list = (hits.get(ip) || []).filter(t => now - t < windowMs)
  list.push(now)
  hits.set(ip, list)
  if (hits.size > 5000) hits.clear()
  return list.length > max
}

export function errorResponse(e: unknown) {
  if (e instanceof KartaError) {
    if (e.code === 'RATE_LIMIT')
      return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(e.retryAfter ?? 60) } })
    return Response.json({ error: e.code === 'BAD_PAYLOAD' ? 'bad_upstream_payload' : 'upstream_error' }, { status: 502 })
  }
  return Response.json({ error: 'internal' }, { status: 500 })
}
