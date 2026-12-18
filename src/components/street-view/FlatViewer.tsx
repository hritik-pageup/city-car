'use client'
import { useEffect, useRef, useState } from 'react'

const MAX = 5

type Props = { src: string; alt: string; zoom: number; onZoom: (z: number) => void }

/** Contain-fit photo with wheel / pinch / drag zoom and pan. */
export default function FlatViewer({ src, alt, zoom, onZoom }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; z: number } | null>(null)

  useEffect(() => { if (zoom <= 1) setPan({ x: 0, y: 0 }) }, [zoom])
  useEffect(() => setPan({ x: 0, y: 0 }), [src])

  const clamp = (p: { x: number; y: number }, z: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return p
    const mx = (r.width * (z - 1)) / 2, my = (r.height * (z - 1)) / 2
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) }
  }
  const setZoom = (z: number) => onZoom(Math.max(1, Math.min(MAX, z)))

  useEffect(() => { setPan(p => clamp(p, zoom)) }, [zoom])

  // Non-passive wheel listener so the page does not scroll while zooming.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => { e.preventDefault(); onZoom(Math.max(1, Math.min(MAX, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))) }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, onZoom])

  return (
    <div
      ref={box}
      className="absolute inset-0 touch-none select-none overflow-hidden"
      style={{ cursor: zoom > 1 ? (drag.current ? 'grabbing' : 'grab') : 'default' }}
      onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2.5)}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId)
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (pts.current.size === 2) {
          const [a, b] = [...pts.current.values()]
          pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; drag.current = null
        } else drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
      }}
      onPointerMove={e => {
        if (!pts.current.has(e.pointerId)) return
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (pinch.current && pts.current.size === 2) {
          const [a, b] = [...pts.current.values()]
          setZoom(pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d))
        } else if (drag.current && zoom > 1) {
          const d = drag.current
          setPan(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }, zoom))
        }
      }}
      onPointerUp={e => { pts.current.delete(e.pointerId); drag.current = null; if (pts.current.size < 2) pinch.current = null }}
      onPointerCancel={e => { pts.current.delete(e.pointerId); drag.current = null; pinch.current = null }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} referrerPolicy="no-referrer" draggable={false}
        className="h-full w-full object-contain"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center' }} />
    </div>
  )
}
