// Shared types and pure helpers (no server-only imports so tests and client can use them).

export type Frame = {
  id: string
  sequenceId: string
  index: number
  lat: number
  lng: number
  heading: number | null
  capturedAt: string | null
  imageUrl: string
  fieldOfView: number | null
  projection: string
  isPanorama: boolean
  credit: string
  sourceUrl: string
}

export const ITEMS_PER_PAGE = 50

export type Candidate = Frame & { distanceM: number }
export type Nearby = { candidates: Candidate[] }
export type RoutePage = { frames: Frame[]; page: number; hasMore: boolean }

const IMAGE_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(kartaview\.org|openstreetcam\.org)\//i

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371008.8
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(bLat - aLat)
  const dLng = rad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Convert one raw KartaView photo into a Frame, or null if unusable. */
export function parseFrame(raw: unknown): Frame | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = r.id == null ? '' : String(r.id)
  const sequenceId = r.sequenceId == null ? '' : String(r.sequenceId)
  const lat = toNum(r.lat)
  const lng = toNum(r.lng)
  const index = toNum(r.sequenceIndex)
  if (!/^\d+$/.test(id) || !/^\d+$/.test(sequenceId)) return null
  if (lat === null || lng === null || index === null) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (r.status !== undefined && r.status !== 'active') return null
  if (r.visibility !== undefined && r.visibility !== 'public') return null

  const imageUrl = [r.fileurlProc, r.imageProcUrl].find(u => typeof u === 'string' && IMAGE_HOSTS.test(u)) as string | undefined
  if (!imageUrl) return null

  const fov = toNum(r.fieldOfView)
  // `heading` is the camera heading (panoramas); for flat photos it is 0 and the travel direction is in `headers`.
  const h1 = toNum(r.heading), h2 = toNum(r.headers)
  const heading = h1 !== null && h1 !== 0 ? h1 : h2 !== null && h2 !== 0 ? h2 : null
  const projection = typeof r.projection === 'string' ? r.projection.toUpperCase() : ''
  const shot = typeof r.shotDate === 'string' && r.shotDate ? r.shotDate : null
  return {
    id, sequenceId, index, lat, lng,
    heading: heading === null ? null : ((heading % 360) + 360) % 360,
    capturedAt: shot,
    imageUrl,
    fieldOfView: fov,
    projection,
    // Candidate signal only; the viewer still verifies the asset loads as a texture before enabling 360 mode.
    isPanorama: (fov !== null && fov >= 360) || projection === 'SPHERE' || projection === 'EQUIRECTANGULAR',
    credit: 'KartaView contributors',
    sourceUrl: `https://kartaview.org/details/${sequenceId}/${index}/track-info`,
  }
}

export function parseFrames(rawList: unknown[]): Frame[] {
  const seen = new Set<string>()
  const out: Frame[] = []
  for (const raw of rawList) {
    const f = parseFrame(raw)
    if (f && !seen.has(f.id)) { seen.add(f.id); out.push(f) }
  }
  return out.sort((a, b) => a.index - b.index)
}

/** Best (closest) frame per sequence, ranked by distance. */
export function rankCandidates(frames: Frame[], lat: number, lng: number, limit = 8): Candidate[] {
  const best = new Map<string, Candidate>()
  for (const f of frames) {
    const distanceM = Math.round(haversineM(lat, lng, f.lat, f.lng))
    const cur = best.get(f.sequenceId)
    if (!cur || distanceM < cur.distanceM) best.set(f.sequenceId, { ...f, distanceM })
  }
  return [...best.values()].sort((a, b) => a.distanceM - b.distanceM).slice(0, limit)
}

export function parseCoords(lat: string | null, lng: string | null, radius: string | null) {
  const num = (s: string | null) => (s === null || s.trim() === '' ? NaN : Number(s))
  const la = num(lat), ln = num(lng)
  const r = radius === null || radius === '' ? 100 : Number(radius)
  if (!Number.isFinite(la) || la < -90 || la > 90) return null
  if (!Number.isFinite(ln) || ln < -180 || ln > 180) return null
  if (!Number.isInteger(r) || r < 1 || r > 500) return null
  return { lat: la, lng: ln, radius: r }
}

/** Initial bearing in degrees (0-360) from point a to point b. */
export function bearingDeg(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const y = Math.sin(rad(bLng - aLng)) * Math.cos(rad(bLat))
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLng - aLng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

/** First page (1-based) likely to hold a frame, since pages are contiguous runs of sequenceIndex. */
export function startPage(index: number): number {
  return Math.max(1, Math.floor(index / ITEMS_PER_PAGE) + 1)
}

/**
 * After loading `page` while looking for `index`, which page to try next (null = give up/found).
 * Handles sequences whose indexes have gaps so a page does not align with floor(index / size).
 */
export function nextSearchPage(index: number, loaded: Frame[], page: number): number | null {
  if (!loaded.length) return page > 1 ? page - 1 : null
  if (loaded.some(f => f.index === index)) return null
  const min = Math.min(...loaded.map(f => f.index)), max = Math.max(...loaded.map(f => f.index))
  if (index < min) return page > 1 ? page - 1 : null
  if (index > max) return page + 1
  return null // index falls in a gap on this page
}
