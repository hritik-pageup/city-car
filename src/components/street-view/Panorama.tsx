'use client'
import { useEffect, useRef } from 'react'
import type { Frame } from '../../lib/kartaview/frame'

const BASE = '/vendor/pannellum-2.5.7/'
type Viewer = { destroy(): void; getYaw(): number; getPitch(): number; getHfov(): number; on(ev: string, cb: (...a: unknown[]) => void): void }
type PannellumGlobal = { viewer(el: HTMLElement, cfg: Record<string, unknown>): Viewer }

let loader: Promise<PannellumGlobal> | null = null
// Loads the locally served Pannellum bundle once, however often the panel is reopened.
function loadPannellum(): Promise<PannellumGlobal> {
  const w = window as unknown as { pannellum?: PannellumGlobal }
  if (w.pannellum) return Promise.resolve(w.pannellum)
  if (loader) return loader
  loader = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-pannellum]')) {
      const css = document.createElement('link')
      css.rel = 'stylesheet'; css.href = BASE + 'pannellum.css'; css.dataset.pannellum = '1'
      document.head.appendChild(css)
    }
    const s = document.createElement('script')
    s.src = BASE + 'pannellum.js'
    s.onload = () => (w.pannellum ? resolve(w.pannellum) : reject(new Error('pannellum missing')))
    s.onerror = () => { loader = null; reject(new Error('pannellum failed to load')) }
    document.head.appendChild(s)
  })
  return loader
}

export type PanoView = { yaw: number; pitch: number; hfov: number }

type Props = {
  frame: Frame
  initial: PanoView
  /** Compass bearing the camera faced; makes yaw compass-relative when known. */
  onView: (v: PanoView, compass: number | null) => void
  onReady: () => void
  onFail: (reason: string) => void
}

export default function Panorama({ frame, initial, onView, onReady, onFail }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const cb = useRef({ onView, onReady, onFail, initial })
  cb.current = { onView, onReady, onFail, initial }

  useEffect(() => {
    let dead = false
    let viewer: Viewer | null = null
    const compass = frame.heading
    loadPannellum().then(p => {
      if (dead || !box.current) return
      const i = cb.current.initial
      const report = () => { if (viewer && !dead) cb.current.onView({ yaw: viewer.getYaw(), pitch: viewer.getPitch(), hfov: viewer.getHfov() }, compass) }
      try {
        viewer = p.viewer(box.current, {
          type: 'equirectangular',
          panorama: frame.imageUrl,
          autoLoad: true,
          crossOrigin: 'anonymous',
          showControls: true,
          showFullscreenCtrl: false,
          compass: false,
          disableKeyboardCtrl: true, // arrow keys step between frames instead
          northOffset: compass ?? 0,
          yaw: i.yaw, pitch: i.pitch, hfov: i.hfov, minHfov: 40, maxHfov: 120,
        })
      } catch (e) {
        cb.current.onFail(e instanceof Error ? e.message : 'viewer error'); return
      }
      viewer.on('load', () => { if (!dead) { cb.current.onReady(); report() } })
      viewer.on('error', (msg: unknown) => { if (!dead) cb.current.onFail(String(msg)) })
      viewer.on('animatefinished', report)
      viewer.on('mouseup', report)
      viewer.on('touchend', report)
    }).catch(e => { if (!dead) cb.current.onFail(String(e?.message ?? e)) })
    return () => { dead = true; try { viewer?.destroy() } catch { /* already gone */ } }
  }, [frame.id, frame.imageUrl, frame.heading])

  return <div ref={box} className="absolute inset-0" role="img" aria-label="360° street panorama. Drag to look around." />
}
