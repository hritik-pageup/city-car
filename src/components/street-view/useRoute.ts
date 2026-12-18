'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { nextSearchPage, startPage, type Candidate, type Frame, type RoutePage } from '../../lib/kartaview/frame'
import { getJson } from './api'

const MAX_LOCATE_PAGES = 4

/**
 * Loads a sequence in pages around the selected frame (not from frame 0), in both directions.
 * Each page is fetched at most once; pages are merged by photo id and sorted by sequenceIndex.
 */
export function useRoute(onError: (e: unknown) => void) {
  const [frames, setFrames] = useState<Frame[]>([])
  const [more, setMore] = useState({ fwd: false, back: false })
  const meta = useRef({ seq: '', lo: 0, hi: 0, fwd: false, back: false, busy: false, ac: null as AbortController | null })
  const err = useRef(onError)
  err.current = onError

  const merge = useCallback((add: Frame[]) => {
    setFrames(prev => {
      const m = new Map(prev.map(f => [f.id, f]))
      add.forEach(f => m.set(f.id, f))
      return [...m.values()].sort((a, b) => a.index - b.index)
    })
  }, [])

  const fetchPage = useCallback(async (page: number) => {
    const m = meta.current
    const seq = m.seq
    const data = await getJson<RoutePage>(`/api/street-view/sequence/${seq}?page=${page}`, m.ac!.signal)
    if (m.seq !== seq) return null
    merge(data.frames)
    return data
  }, [merge])

  const sync = () => { const m = meta.current; setMore({ fwd: m.fwd, back: m.back }) }

  const open = useCallback(async (c: Candidate) => {
    const m = meta.current
    m.ac?.abort()
    const ac = new AbortController()
    Object.assign(m, { seq: c.sequenceId, lo: 0, hi: 0, fwd: false, back: false, busy: true, ac })
    setFrames([c]); setMore({ fwd: false, back: false })
    try {
      const more = new Map<number, boolean>()
      let page = startPage(c.index)
      for (let i = 0; i < MAX_LOCATE_PAGES; i++) {
        const data = await fetchPage(page)
        if (!data) return
        more.set(page, data.hasMore)
        m.lo = m.lo ? Math.min(m.lo, page) : page
        m.hi = Math.max(m.hi, page)
        const next = nextSearchPage(c.index, data.frames, page)
        if (next === null || next < 1) break
        page = next
      }
      m.back = m.lo > 1
      m.fwd = more.get(m.hi) === true
    } catch (e) {
      if ((e as Error).name !== 'AbortError') err.current(e)
    } finally {
      if (m.ac === ac) { m.busy = false; sync() }
    }
  }, [fetchPage])

  const loadMore = useCallback(async (dir: 'fwd' | 'back') => {
    const m = meta.current
    if (m.busy || !m.ac || (dir === 'fwd' ? !m.fwd : !m.back)) return
    m.busy = true
    const ac = m.ac
    try {
      const page = dir === 'fwd' ? m.hi + 1 : m.lo - 1
      const data = await fetchPage(page)
      if (!data) return
      if (dir === 'fwd') { m.hi = page; m.fwd = data.hasMore && data.frames.length > 0 }
      else { m.lo = page; m.back = page > 1 }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') err.current(e)
    } finally {
      if (m.ac === ac) { m.busy = false; sync() }
    }
  }, [fetchPage])

  useEffect(() => () => meta.current.ac?.abort(), [])
  const reset = useCallback(() => { meta.current.ac?.abort(); meta.current.seq = ''; setFrames([]); setMore({ fwd: false, back: false }) }, [])

  return { frames, more, open, loadMore, reset }
}
