'use client'
import { useEffect, useRef, useState } from 'react'
import type { Map as MLMap, Marker } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Candidate, Frame } from '../../lib/kartaview/frame'

const STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const ROUTE_SRC = 'sv-route'

type Props = {
  pin: { lat: number; lng: number } | null
  current: Frame | null
  /** Compass direction of travel / view, degrees; null hides the arrow. */
  bearing: number | null
  route: Frame[]
  candidates: Candidate[]
  onPick: (lat: number, lng: number) => void
  onCandidate: (c: Candidate) => void
  /** Bumped when the container is resized (sheet collapsed/expanded). */
  resizeKey?: string
}

function el(html: string, cls = '') {
  const d = document.createElement('div')
  d.className = cls; d.innerHTML = html
  return d
}

export default function StreetMap({ pin, current, bearing, route, candidates, onPick, onCandidate, resizeKey }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const ready = useRef(false)
  const ml = useRef<typeof import('maplibre-gl') | null>(null)
  const pinMk = useRef<Marker | null>(null)
  const camMk = useRef<{ mk: Marker; arrow: HTMLElement } | null>(null)
  const candMk = useRef<Marker[]>([])
  const latest = useRef({ route, onPick })
  latest.current = { route, onPick }
  const failed = useRef(false)
  const [up, setUp] = useState(false) // true once the map object exists; effects below re-run then

  useEffect(() => {
    let dead = false
    import('maplibre-gl').then(lib => {
      if (dead || !box.current) return
      ml.current = lib
      // The bundled worker URL is mangled by webpack; serve the package's own worker files from /public instead.
      if (!lib.getWorkerUrl()) lib.setWorkerUrl('/vendor/maplibre-gl-6.22.0/maplibre-gl-worker.mjs')
      const m = new lib.Map({
        container: box.current, style: STYLE, center: [0, 20], zoom: 1.5,
        attributionControl: { compact: true }, dragRotate: false, touchPitch: false,
      })
      map.current = m
      setUp(true)
      m.addControl(new lib.NavigationControl({ showCompass: false }), 'top-left')
      m.on('click', e => latest.current.onPick(e.lngLat.lat, e.lngLat.lng))
      m.on('error', () => { failed.current = true }) // tiles failing must never break street view itself
      m.on('load', () => {
        ready.current = true
        m.addSource(ROUTE_SRC, { type: 'geojson', data: line(latest.current.route) })
        m.addLayer({ id: ROUTE_SRC, type: 'line', source: ROUTE_SRC, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ff7a1a', 'line-width': 4, 'line-opacity': 0.9 } })
      })
    }).catch(() => { failed.current = true })
    return () => {
      dead = true
      candMk.current.forEach(k => k.remove()); candMk.current = []
      pinMk.current?.remove(); camMk.current?.mk.remove()
      pinMk.current = null; camMk.current = null
      map.current?.remove(); map.current = null; ready.current = false; setUp(false)
    }
  }, [])

  useEffect(() => { const t = setTimeout(() => map.current?.resize(), 220); return () => clearTimeout(t) }, [resizeKey])

  // Requested pin, kept separate from the actual camera position.
  useEffect(() => {
    const lib = ml.current, m = map.current
    if (!up || !lib || !m) return
    pinMk.current?.remove(); pinMk.current = null
    if (!pin) return
    pinMk.current = new lib.Marker({ element: el('', 'sv-pin'), anchor: 'bottom' }).setLngLat([pin.lng, pin.lat]).addTo(m)
    m.jumpTo({ center: [pin.lng, pin.lat], zoom: Math.max(m.getZoom(), 16) }) // instant, so a later recenter cannot cancel it
  }, [pin, up])

  // Nearby routes (closest frame of each), clickable.
  useEffect(() => {
    const lib = ml.current, m = map.current
    if (!up || !lib || !m) return
    candMk.current.forEach(k => k.remove()); candMk.current = []
    candidates.forEach(c => {
      const d = el('', 'sv-cand'); d.title = `Route ${c.sequenceId} · ${c.distanceM} m`
      d.setAttribute('role', 'button'); d.tabIndex = 0; d.setAttribute('aria-label', d.title)
      const open = (ev: Event) => { ev.stopPropagation(); onCandidate(c) }
      d.addEventListener('click', open)
      d.addEventListener('keydown', ev => { if ((ev as KeyboardEvent).key === 'Enter') open(ev) })
      candMk.current.push(new lib.Marker({ element: d }).setLngLat([c.lng, c.lat]).addTo(m))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, up])

  useEffect(() => {
    const m = map.current
    if (m && ready.current) (m.getSource(ROUTE_SRC) as unknown as { setData(d: unknown): void } | undefined)?.setData(line(route))
  }, [route])

  // Active camera marker with direction arrow.
  useEffect(() => {
    const lib = ml.current, m = map.current
    if (!up || !lib || !m || !current) { camMk.current?.mk.remove(); camMk.current = null; return }
    if (!camMk.current) {
      const root = el('<div class="sv-arrow"></div><div class="sv-dot"></div>', 'sv-cam')
      camMk.current = { mk: new lib.Marker({ element: root }).setLngLat([current.lng, current.lat]).addTo(m), arrow: root.firstChild as HTMLElement }
    }
    camMk.current.mk.setLngLat([current.lng, current.lat])
    const a = camMk.current.arrow
    a.style.display = bearing === null ? 'none' : 'block'
    if (bearing !== null) a.style.transform = `translate(-50%, -100%) rotate(${bearing}deg)`
    // Keep the camera comfortably inside the view (clear of controls and attribution).
    const pt = m.project([current.lng, current.lat]), c = m.getCanvas()
    const w = c.clientWidth, h = c.clientHeight
    if (pt.x < 50 || pt.y < 50 || pt.x > w - 50 || pt.y > h - 70) m.easeTo({ center: [current.lng, current.lat], duration: 300 })
  }, [current, bearing, up])

  return (
    <>
      <div ref={box} className="h-full w-full" aria-label="Map showing the street photo location" />
      <style>{`
        .sv-pin{width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#ff3b6b;border:2px solid #fff;box-shadow:0 1px 4px #0008}
        .sv-cand{width:12px;height:12px;border-radius:50%;background:#3ddc84;border:2px solid #fff;cursor:pointer;box-shadow:0 1px 3px #0007}
        .sv-cand:focus-visible{outline:2px solid #fff;outline-offset:2px}
        .sv-cam{position:relative;width:16px;height:16px}
        .sv-dot{position:absolute;inset:0;border-radius:50%;background:#2f7bff;border:3px solid #fff;box-shadow:0 0 0 2px #2f7bff88}
        .sv-arrow{position:absolute;left:50%;top:50%;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:26px solid #2f7bffcc;transform-origin:50% 100%;transform:translate(-50%,-100%);pointer-events:none;margin-top:-6px}
      `}</style>
    </>
  )
}

function line(route: Frame[]) {
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: route.map(f => [f.lng, f.lat]) } }
}
