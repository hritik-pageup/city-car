'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { haversineM, type Candidate, type Frame, type Nearby, type RoutePage } from '../../lib/kartaview/frame'

const PRESETS = [
  { name: 'Jakarta (documented sample)', lat: -6.193932715082624, lng: 106.84937065233879 },
  { name: 'Jabalpur (no coverage found)', lat: 23.1815, lng: 79.9864 },
]
const MAX_SCAN_PAGES = 8

class ApiError extends Error {
  constructor(public status: number, public retryAfter = 0) { super(String(status)) }
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new ApiError(res.status, Number(res.headers.get('retry-after')) || 0)
  return res.json()
}

function describe(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 429) return `Too many requests. Try again in ${e.retryAfter || 60}s.`
    if (e.status === 400) return 'Those coordinates are not valid.'
    return 'Street imagery service is unavailable. Please retry.'
  }
  return 'Something went wrong. Please retry.'
}

export default function StreetViewPanel() {
  const [lat, setLat] = useState(String(PRESETS[0].lat))
  const [lng, setLng] = useState(String(PRESETS[0].lng))
  const [radius, setRadius] = useState(100)
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [empty, setEmpty] = useState(false)
  const [candidates, setCandidates] = useState<Candidate[]>([])

  const [route, setRoute] = useState<Frame[]>([])
  const [target, setTarget] = useState<Frame | null>(null)
  const [shown, setShown] = useState<Frame | null>(null)
  const [loadingImg, setLoadingImg] = useState(false)
  const [imgError, setImgError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [playing, setPlaying] = useState(false)

  const searchId = useRef(0)
  const searchAbort = useRef<AbortController | null>(null)
  const routeAbort = useRef<AbortController | null>(null)
  const routeMeta = useRef({ seq: '', next: 1, hasMore: false, fetching: false })
  const panelRef = useRef<HTMLDivElement>(null)
  const reducedMotion = useRef(false)

  useEffect(() => {
    reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    return () => { searchAbort.current?.abort(); routeAbort.current?.abort() }
  }, [])

  const mergeFrames = useCallback((add: Frame[]) => {
    setRoute(prev => {
      const m = new Map(prev.map(f => [f.id, f]))
      add.forEach(f => m.set(f.id, f))
      return [...m.values()].sort((a, b) => a.index - b.index)
    })
  }, [])

  const fetchNextPage = useCallback(async (signal: AbortSignal) => {
    const meta = routeMeta.current
    if (meta.fetching || !meta.hasMore) return null
    meta.fetching = true
    const seq = meta.seq
    try {
      const data = await getJson<RoutePage>(`/api/street-view/sequence/${seq}?page=${meta.next}`, signal)
      if (meta.seq !== seq) return null
      meta.next = data.page + 1
      meta.hasMore = data.hasMore
      mergeFrames(data.frames)
      return data.frames
    } finally {
      meta.fetching = false
    }
  }, [mergeFrames])

  const search = useCallback(async (r: number) => {
    const id = ++searchId.current
    searchAbort.current?.abort()
    routeAbort.current?.abort()
    const ac = new AbortController()
    searchAbort.current = ac
    setBusy(true); setMessage(null); setEmpty(false); setPlaying(false)
    const la = Number(lat), ln = Number(lng)
    try {
      const data = await getJson<Nearby>(`/api/street-view/nearby?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&radius=${r}`, ac.signal)
      if (id !== searchId.current) return
      setPin({ lat: la, lng: ln }); setRadius(r)
      setCandidates(data.candidates)
      setEmpty(data.candidates.length === 0)
      setRoute([]); setShown(null); setTarget(null)
      if (data.candidates.length) openCandidate(data.candidates[0])
    } catch (e) {
      if (id !== searchId.current || (e as Error).name === 'AbortError') return
      setMessage(describe(e))
    } finally {
      if (id === searchId.current) setBusy(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng])

  function openCandidate(c: Candidate) {
    routeAbort.current?.abort()
    const ac = new AbortController()
    routeAbort.current = ac
    routeMeta.current = { seq: c.sequenceId, next: 1, hasMore: true, fetching: false }
    setRoute([c]); setTarget(c); setPlaying(false); setZoom(1); setImgError(null)
    // Background: scan pages (bounded) until the clicked frame's neighbourhood is loaded.
    ;(async () => {
      try {
        for (let i = 0; i < MAX_SCAN_PAGES; i++) {
          const frames = await fetchNextPage(ac.signal)
          if (!frames || frames.some(f => f.id === c.id) || !routeMeta.current.hasMore) break
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setMessage(describe(e))
      }
    })()
  }

  // Load the target image; only swap the visible frame once it has decoded.
  useEffect(() => {
    if (!target) return
    let cancelled = false
    setLoadingImg(true)
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      setShown(target); setLoadingImg(false); setImgError(null)
    }
    img.onerror = () => {
      if (cancelled) return
      setLoadingImg(false); setPlaying(false)
      setImgError('This photo could not be loaded.')
    }
    img.src = target.imageUrl
    return () => { cancelled = true; img.onload = img.onerror = null }
  }, [target])

  const idx = shown ? route.findIndex(f => f.id === shown.id) : -1
  const prev = idx > 0 ? route[idx - 1] : null
  const next = idx >= 0 && idx < route.length - 1 ? route[idx + 1] : null

  // Preload adjacent frames; fetch more pages when close to the end.
  useEffect(() => {
    ;[prev, next].forEach(f => { if (f) new Image().src = f.imageUrl })
    if (idx >= 0 && route.length - idx <= 5 && routeMeta.current.hasMore && routeAbort.current) {
      fetchNextPage(routeAbort.current.signal).catch(() => {})
    }
  }, [idx, prev, next, route.length, fetchNextPage])

  const go = useCallback((f: Frame | null) => { if (f) { setTarget(f); setZoom(1); setImgError(null) } }, [])

  // Autoplay: advance after the current image is displayed.
  useEffect(() => {
    if (!playing) return
    if (!next) { if (!routeMeta.current.hasMore) setPlaying(false); return }
    if (loadingImg) return
    const t = setTimeout(() => go(next), 900)
    return () => clearTimeout(t)
  }, [playing, next, loadingImg, go])

  useEffect(() => {
    const onHide = () => { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  function onKey(e: React.KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); setPlaying(false); go(next) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); setPlaying(false); go(prev) }
    else if (e.key === '+' || e.key === '=') setZoom(z => Math.min(4, z + 0.5))
    else if (e.key === '-') setZoom(z => Math.max(1, z - 0.5))
    else if (e.key === '0') setZoom(1)
  }

  const distance = shown && pin ? Math.round(haversineM(pin.lat, pin.lng, shown.lat, shown.lng)) : null
  const field = 'rounded border border-white/30 bg-black/40 px-2 py-2 text-sm text-white'

  return (
    <div ref={panelRef} tabIndex={-1} onKeyDown={onKey} className="fixed inset-0 flex flex-col overflow-auto bg-[#06071b] outline-none lg:flex-row">
      <aside className="w-full shrink-0 space-y-4 p-4 lg:w-[360px] lg:overflow-auto">
        <a href="/" className="text-sm text-[#3ddc84] underline">← Back to game</a>
        <h2 style={{ fontSize: 28, margin: 0 }}>Street View</h2>
        <form onSubmit={e => { e.preventDefault(); search(100) }} className="space-y-3">
          <select aria-label="Preset location" className={field + ' w-full'} onChange={e => {
            const p = PRESETS[Number(e.target.value)]; if (p) { setLat(String(p.lat)); setLng(String(p.lng)) }
          }} defaultValue="0">
            {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
          </select>
          <div className="flex gap-2">
            <label className="flex-1 text-xs">Latitude
              <input className={field + ' w-full'} inputMode="decimal" value={lat} onChange={e => setLat(e.target.value)} /></label>
            <label className="flex-1 text-xs">Longitude
              <input className={field + ' w-full'} inputMode="decimal" value={lng} onChange={e => setLng(e.target.value)} /></label>
          </div>
          <button type="submit" disabled={busy} className="w-full rounded bg-[#ff7a1a] py-3 disabled:opacity-60">
            {busy ? 'Searching…' : 'Find street photos'}
          </button>
        </form>

        {message && <p role="alert" className="text-sm text-red-300" style={{ margin: 0 }}>{message}{' '}
          <button className="underline" onClick={() => search(radius)}>Retry</button></p>}

        {empty && (
          <div role="status" className="rounded border border-white/20 p-3 text-sm">
            No street photos found within {radius} m.
            {radius < 500 && <button className="mt-2 w-full rounded border border-[#3ddc84] py-2" onClick={() => search(500)}>Search up to 500 m</button>}
          </div>
        )}

        {candidates.length > 1 && (
          <div>
            <small>Routes nearby</small>
            {candidates.map(c => (
              <button key={c.sequenceId} onClick={() => { openCandidate(c); panelRef.current?.focus() }}
                className={'mt-2 w-full justify-between rounded border px-3 py-2 text-sm normal-case ' + (shown?.sequenceId === c.sequenceId ? 'border-[#3ddc84]' : 'border-white/20')}>
                <span>Route {c.sequenceId}</span><span>{c.distanceM} m · {c.capturedAt?.slice(0, 10) ?? 'n/a'}</span>
              </button>
            ))}
          </div>
        )}

        <p className="text-xs text-white/60" style={{ fontSize: 12 }}>
          Keys: ←/→ previous/next frame, +/− zoom, 0 reset. Imagery © KartaView contributors,{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.
          Images are shown unmodified.
        </p>
      </aside>

      <section className="relative min-h-[60vh] flex-1 bg-black" aria-label="Street photo viewer">
        {shown ? (
          <>
            <div className="absolute inset-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shown.imageUrl} alt={`Street photo captured ${shown.capturedAt ?? 'at unknown date'}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain transition-transform duration-150"
                style={{ transform: `scale(${zoom})` }} />
            </div>
            {loadingImg && <div className="absolute right-3 top-3 rounded bg-black/70 px-3 py-1 text-xs">Loading…</div>}
            {imgError && <div role="alert" className="absolute left-3 top-3 rounded bg-red-900/90 px-3 py-2 text-sm">{imgError}</div>}
            {shown.isPanorama && <div className="absolute left-3 bottom-24 rounded bg-black/70 px-3 py-1 text-xs">360° capture shown as a flat photo</div>}

            <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/90 to-transparent p-3">
              <div className="text-xs text-white/80">
                Frame {idx + 1}{routeMeta.current.hasMore ? '+' : ` / ${route.length}`} · seq {shown.sequenceId} ·
                {' '}{shown.capturedAt ? shown.capturedAt.slice(0, 10) : 'date unknown'}
                {distance !== null && ` · ${distance} m from pin`}
                {shown.heading !== null && ` · heading ${Math.round(shown.heading)}°`}
                {' · '}{shown.lat.toFixed(5)}, {shown.lng.toFixed(5)}
                {' · '}<a className="underline" href={shown.sourceUrl} target="_blank" rel="noreferrer">{shown.credit} on KartaView</a>
              </div>
              <div className="flex flex-wrap gap-2">
                <button aria-label="Previous frame" disabled={!prev} onClick={() => { setPlaying(false); go(prev) }} className="rounded border border-white/30 px-4 py-2 disabled:opacity-40">◀ Prev</button>
                <button aria-label={playing ? 'Pause' : 'Play'} disabled={!next || reducedMotion.current} onClick={() => setPlaying(p => !p)} className="rounded border border-white/30 px-4 py-2 disabled:opacity-40">{playing ? '❚❚ Pause' : '▶ Play'}</button>
                <button aria-label="Next frame" disabled={!next} onClick={() => { setPlaying(false); go(next) }} className="rounded border border-white/30 px-4 py-2 disabled:opacity-40">Next ▶</button>
                <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - 0.5))} className="rounded border border-white/30 px-3 py-2 disabled:opacity-40">−</button>
                <button aria-label="Zoom in" disabled={zoom >= 4} onClick={() => setZoom(z => Math.min(4, z + 0.5))} className="rounded border border-white/30 px-3 py-2 disabled:opacity-40">+</button>
                <button aria-label="Reset zoom" onClick={() => setZoom(1)} className="rounded border border-white/30 px-3 py-2">Reset</button>
              </div>
            </div>
          </>
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-white/60">
            {busy || loadingImg ? 'Loading street photo…' : 'Pick a location and search to see street photos.'}
          </div>
        )}
      </section>
    </div>
  )
}
