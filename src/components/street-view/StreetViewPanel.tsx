'use client'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState } from 'react'
import { bearingDeg, haversineM, type Candidate, type Frame, type Nearby } from '../../lib/kartaview/frame'
import { describe, getJson } from './api'
import FlatViewer from './FlatViewer'
import type { PanoView } from './Panorama'
import { useRoute } from './useRoute'

// Browser-only, heavy: loaded on demand.
const Panorama = dynamic(() => import('./Panorama'), { ssr: false })
const StreetMap = dynamic(() => import('./StreetMap'), { ssr: false, loading: () => <div className="grid h-full place-items-center text-xs text-white/60">Loading map…</div> })

const PRESETS = [
  { name: 'Jakarta (documented sample)', lat: -6.193932715082624, lng: 106.84937065233879 },
  { name: 'New York (has 360° panoramas)', lat: 40.7128, lng: -74.006 },
  { name: 'Jabalpur (no coverage found)', lat: 23.1815, lng: 79.9864 },
]
const btn = 'rounded border border-white/30 bg-black/50 px-4 py-2 disabled:opacity-40'
const field = 'rounded border border-white/30 bg-black/40 px-2 py-2 text-sm text-white'

function parseDeg(s: string, max: number) {
  const n = s.trim() === '' ? NaN : Number(s)
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null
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

  const [target, setTarget] = useState<Frame | null>(null)
  const [shown, setShown] = useState<Frame | null>(null)
  const [loadingImg, setLoadingImg] = useState(false)
  const [imgError, setImgError] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [panoFailed, setPanoFailed] = useState<Record<string, string>>({})
  const [panoBearing, setPanoBearing] = useState<number | null>(null)
  const [mapMode, setMapMode] = useState<'hidden' | 'mini' | 'large'>('mini')
  const [reduced, setReduced] = useState(false)
  const [retryTick, setRetryTick] = useState(0)

  const searchId = useRef(0)
  const searchAbort = useRef<AbortController | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panoView = useRef<PanoView>({ yaw: 0, pitch: 0, hfov: 100 })
  const onRouteError = useCallback((e: unknown) => setMessage(describe(e)), [])
  const { frames: route, more, open, loadMore, reset } = useRoute(onRouteError)

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return () => searchAbort.current?.abort()
  }, [])

  const openCandidate = useCallback((c: Candidate) => {
    setTarget(c); setPlaying(false); setZoom(1); setImgError(null)
    open(c)
  }, [open])

  const search = useCallback(async (latS: string, lngS: string, r: number) => {
    const la = parseDeg(latS, 90), ln = parseDeg(lngS, 180)
    if (la === null || ln === null) { setMessage('Enter a latitude between −90 and 90 and a longitude between −180 and 180.'); return }
    const id = ++searchId.current
    searchAbort.current?.abort()
    const ac = new AbortController()
    searchAbort.current = ac
    setBusy(true); setMessage(null); setEmpty(false); setPlaying(false)
    try {
      const data = await getJson<Nearby>(`/api/street-view/nearby?lat=${la}&lng=${ln}&radius=${r}`, ac.signal)
      if (id !== searchId.current) return // a newer selection won
      setPin({ lat: la, lng: ln }); setRadius(r)
      setCandidates(data.candidates)
      setEmpty(data.candidates.length === 0)
      history.replaceState(null, '', `?lat=${la}&lng=${ln}`)
      if (data.candidates.length) openCandidate(data.candidates[0])
      else { reset(); setTarget(null); setShown(null) }
    } catch (e) {
      if (id !== searchId.current || (e as Error).name === 'AbortError') return
      setMessage(describe(e))
    } finally {
      if (id === searchId.current) setBusy(false)
    }
  }, [openCandidate, reset])

  // Deep link: /street-view?lat=..&lng=.. (used by the game).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const a = q.get('lat'), b = q.get('lng')
    if (a && b && parseDeg(a, 90) !== null && parseDeg(b, 180) !== null) {
      setLat(a); setLng(b); search(a, b, 100)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Decode the target image; only swap the visible frame once it is ready. A stalled load times out.
  useEffect(() => {
    if (!target) return
    let cancelled = false
    setLoadingImg(true)
    const img = new Image()
    const fail = (msg: string) => {
      if (cancelled) return
      cancelled = true; img.onload = img.onerror = null; img.src = ''
      setLoadingImg(false); setPlaying(false); setImgError(msg)
    }
    const timer = setTimeout(() => fail('This photo is taking too long to load.'), 20000)
    img.onload = () => { if (!cancelled) { clearTimeout(timer); setShown(target); setLoadingImg(false); setImgError(null) } }
    img.onerror = () => { clearTimeout(timer); fail('This photo could not be loaded.') }
    img.src = target.imageUrl
    return () => { cancelled = true; clearTimeout(timer); img.onload = img.onerror = null }
  }, [target, retryTick])

  const idx = shown ? route.findIndex(f => f.id === shown.id) : -1
  const prev = idx > 0 ? route[idx - 1] : null
  const next = idx >= 0 && idx < route.length - 1 ? route[idx + 1] : null
  const failedOnce = useRef(new Set<string>())

  // Preload neighbours; load further pages when close to either end.
  useEffect(() => {
    ;[prev, next].forEach(f => { if (f && !f.isPanorama) new Image().src = f.imageUrl })
    if (idx < 0) return
    if (route.length - 1 - idx <= 5 && more.fwd) loadMore('fwd')
    if (idx <= 5 && more.back) loadMore('back')
  }, [idx, prev, next, route.length, more, loadMore])

  const go = useCallback((f: Frame | null) => { if (f) { setTarget(f); setZoom(1); setImgError(null) } }, [])

  // Autoplay: advance once the current frame is displayed. Stops at the end of the route.
  useEffect(() => {
    if (!playing || loadingImg || imgError) return
    if (!next) { if (!more.fwd) setPlaying(false); return }
    const t = setTimeout(() => go(next), 1000)
    return () => clearTimeout(t)
  }, [playing, next, loadingImg, imgError, more.fwd, go])

  useEffect(() => {
    const onHide = () => { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); setPlaying(false); go(next) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); setPlaying(false); go(prev) }
    else if (e.key === ' ' && t.tagName !== 'BUTTON' && next && !reduced) { e.preventDefault(); setPlaying(p => !p) }
    else if (e.key === 'Escape') setPlaying(false)
    else if (e.key === '+' || e.key === '=') setZoom(z => Math.min(5, z + 0.5))
    else if (e.key === '-') setZoom(z => Math.max(1, z - 0.5))
    else if (e.key === '0') setZoom(1)
  }

  // Keys work anywhere on the page (the panel is the whole page), not only while it holds focus.
  const keyRef = useRef(onKey)
  keyRef.current = onKey
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const usePano = !!shown && shown.isPanorama && !panoFailed[shown.id]
  const failMsg = shown ? panoFailed[shown.id] : undefined

  // Direction shown on the map: panorama view > direction of travel > recorded heading.
  let bearing: number | null = null
  if (shown) {
    const toward = (a: Frame, b: Frame) => (haversineM(a.lat, a.lng, b.lat, b.lng) > 1 ? bearingDeg(a.lat, a.lng, b.lat, b.lng) : null)
    bearing = usePano && panoBearing !== null ? panoBearing
      : (next && toward(shown, next)) ?? (prev && toward(prev, shown)) ?? shown.heading
  }

  const distance = shown && pin ? Math.round(haversineM(pin.lat, pin.lng, shown.lat, shown.lng)) : null
  const pick = useCallback((la: number, ln: number) => {
    const a = la.toFixed(6), b = ln.toFixed(6)
    setLat(a); setLng(b); search(a, b, 100)
  }, [search])
  const onPanoView = useCallback((v: PanoView, compass: number | null) => {
    panoView.current = v
    setPanoBearing(compass === null ? null : (((v.yaw + compass) % 360) + 360) % 360)
  }, [])
  const onPanoReady = useCallback(() => setImgError(null), [])
  const onPanoFail = useCallback((id: string) => (reason: string) => {
    if (failedOnce.current.has(id)) return
    failedOnce.current.add(id)
    setPanoFailed(p => ({ ...p, [id]: reason }))
  }, [])

  const big = mapMode === 'large' || (!shown && mapMode !== 'hidden')
  const mapBox = mapMode === 'hidden' ? 'hidden'
    : big ? 'inset-3 sm:inset-6' : 'bottom-24 right-3 h-[34vh] max-h-[260px] min-h-[150px] w-[46vw] max-w-[320px] sm:bottom-28'

  return (
    <div ref={panelRef} tabIndex={-1} className="fixed inset-0 flex flex-col overflow-auto bg-[#06071b] outline-none lg:flex-row">
      <aside className="w-full shrink-0 space-y-4 p-4 lg:w-[360px] lg:overflow-auto">
        <a href="/" className="text-sm text-[#3ddc84] underline">← Back to game</a>
        <h2 style={{ fontSize: 28, margin: 0 }}>Street View</h2>
        <form onSubmit={e => { e.preventDefault(); search(lat, lng, 100) }} className="space-y-3">
          <select aria-label="Preset location" className={field + ' w-full'} defaultValue="" onChange={e => {
            const p = PRESETS[Number(e.target.value)]
            if (p) { setLat(String(p.lat)); setLng(String(p.lng)); search(String(p.lat), String(p.lng), 100) }
          }}>
            <option value="" disabled>Choose a preset…</option>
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
          <p className="text-xs text-white/60" style={{ margin: 0 }}>Or click anywhere on the map to look there.</p>
        </form>

        {message && <p role="alert" className="text-sm text-red-300" style={{ margin: 0 }}>{message}{' '}
          <button className="underline" onClick={() => search(lat, lng, radius)}>Retry</button></p>}

        {empty && (
          <div role="status" className="rounded border border-white/20 p-3 text-sm">
            No street photos found nearby (within {radius} m).
            {radius < 500 && <button className="mt-2 w-full rounded border border-[#3ddc84] py-2" onClick={() => search(lat, lng, 500)}>Search up to 500 m</button>}
          </div>
        )}

        {candidates.length > 0 && (
          <div>
            <small>Routes nearby</small>
            {candidates.map(c => (
              <button key={c.sequenceId} onClick={() => { openCandidate(c); panelRef.current?.focus() }}
                aria-pressed={shown?.sequenceId === c.sequenceId}
                className={'mt-2 w-full justify-between rounded border px-3 py-2 text-sm normal-case ' + (shown?.sequenceId === c.sequenceId ? 'border-[#3ddc84]' : 'border-white/20')}>
                <span>Route {c.sequenceId}{c.isPanorama ? ' · 360°' : ''}</span><span>{c.distanceM} m · {c.capturedAt?.slice(0, 10) ?? 'n/a'}</span>
              </button>
            ))}
            {candidates[0].distanceM > 100 && <p className="mt-2 text-xs text-white/60" style={{ margin: 0 }}>Nearest photo is {candidates[0].distanceM} m from your selection.</p>}
          </div>
        )}

        <p className="text-xs text-white/60" style={{ fontSize: 12 }}>
          Keys: ←/→ previous/next frame, Space play/pause, +/− zoom, 0 reset. Imagery © KartaView contributors,{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
          {' · '}<a className="underline" href="https://kartaview.org/terms" target="_blank" rel="noreferrer">Terms</a>.
          Images are shown unmodified. Map © OpenStreetMap contributors, OpenFreeMap.
        </p>
      </aside>

      <section className="relative min-h-[60vh] flex-1 bg-black" aria-label="Street photo viewer">
        {shown && (
          <>
            <div className="absolute inset-0 overflow-hidden">
              {usePano
                ? <Panorama key={shown.id} frame={shown} initial={panoView.current} onView={onPanoView} onReady={onPanoReady} onFail={onPanoFail(shown.id)} />
                : <FlatViewer src={shown.imageUrl} zoom={zoom} onZoom={setZoom} alt={`Street photo captured ${shown.capturedAt ?? 'at unknown date'}`} />}
            </div>
            {loadingImg && <div role="status" className="absolute right-3 top-3 rounded bg-black/70 px-3 py-1 text-xs">Loading…</div>}
            {imgError && <div role="alert" className="absolute left-3 top-10 z-10 max-w-[70%] rounded bg-red-900/90 px-3 py-2 text-sm">{imgError} The previous frame is still shown. <button className="underline" onClick={() => setRetryTick(t => t + 1)}>Retry</button></div>}
            {shown.isPanorama && failMsg && <div role="status" className="absolute left-3 top-14 max-w-[70%] rounded bg-black/70 px-3 py-1 text-xs">360° view unavailable here, showing a flat preview.</div>}
            {!shown.isPanorama && <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/60 px-2 py-1 text-[11px] text-white/80">Single-direction photo. Looking behind the camera is not possible.</div>}
          </>
        )}
        {!shown && (
          <div className="absolute left-3 top-3 z-20 max-w-[60%] rounded bg-black/70 px-3 py-2 text-sm text-white/80">
            {busy || loadingImg ? 'Loading street photo…' : imgError ? <span role="alert">{imgError} <button className="underline" onClick={() => setRetryTick(t => t + 1)}>Retry</button></span> : 'Pick a location, or click the map, to see street photos.'}
          </div>
        )}

        <div className={'absolute z-10 overflow-hidden rounded-lg border border-white/30 bg-[#0e1027] shadow-lg ' + mapBox}>
          <StreetMap pin={pin} current={shown} bearing={bearing} route={route} candidates={candidates}
            onPick={pick} onCandidate={openCandidate} resizeKey={mapMode + (shown ? '1' : '0')} />
        </div>
        <button aria-label={mapMode === 'hidden' ? 'Show map' : 'Change map size'} aria-pressed={mapMode !== 'hidden'}
          onClick={() => setMapMode(m => (m === 'hidden' ? 'mini' : m === 'mini' ? 'large' : 'hidden'))}
          className="absolute right-3 top-3 z-20 rounded border border-white/40 bg-black/70 px-3 py-1 text-xs">
          Map: {mapMode === 'hidden' ? 'off' : mapMode === 'mini' ? 'small' : 'large'}
        </button>

        {shown && (
          <div className="absolute inset-x-0 bottom-0 z-[5] space-y-2 bg-gradient-to-t from-black/90 to-transparent p-3">
            <div className="text-xs text-white/80">
              #{shown.index}{more.fwd ? '+' : ''} · route {shown.sequenceId} ·{' '}
              {shown.capturedAt ? shown.capturedAt.slice(0, 10) : 'date unknown'}
              {distance !== null && ` · ${distance} m from pin`}
              {' · '}{shown.lat.toFixed(5)}, {shown.lng.toFixed(5)}
              {' · '}<a className="underline" href={shown.sourceUrl} target="_blank" rel="noreferrer">{shown.credit} on KartaView</a>
              {' · '}<a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            </div>
            <div className="flex flex-wrap gap-2">
              <button aria-label="Previous frame" disabled={!prev} onClick={() => { setPlaying(false); go(prev) }} className={btn}>◀ Prev</button>
              <button aria-label={playing ? 'Pause' : 'Play'} disabled={!next || reduced} onClick={() => setPlaying(p => !p)} className={btn}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
              <button aria-label="Next frame" disabled={!next} onClick={() => { setPlaying(false); go(next) }} className={btn}>Next ▶</button>
              {!usePano && <>
                <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - 0.5))} className={btn + ' !px-3'}>−</button>
                <button aria-label="Zoom in" disabled={zoom >= 5} onClick={() => setZoom(z => Math.min(5, z + 0.5))} className={btn + ' !px-3'}>+</button>
                <button aria-label="Reset zoom" disabled={zoom === 1} onClick={() => setZoom(1)} className={btn + ' !px-3'}>Reset</button>
              </>}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
