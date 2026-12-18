import { parseCoords, parseFrames, rankCandidates, type Nearby } from '../../../../lib/kartaview/frame'
import { errorResponse, getPhotos, limited } from '../../../../lib/kartaview/server'

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const c = parseCoords(q.get('lat'), q.get('lng'), q.get('radius'))
  if (!c) return Response.json({ error: 'invalid_params' }, { status: 400 })
  if (limited(request)) return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '30' } })
  try {
    const { data } = await getPhotos({
      lat: String(c.lat), lng: String(c.lng), radius: String(c.radius), join: 'sequence',
    })
    const body: Nearby = { candidates: rankCandidates(parseFrames(data), c.lat, c.lng) }
    return Response.json(body)
  } catch (e) {
    return errorResponse(e)
  }
}
