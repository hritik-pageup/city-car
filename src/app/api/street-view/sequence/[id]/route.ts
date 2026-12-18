import { parseFrames, type RoutePage } from '../../../../../lib/kartaview/frame'
import { errorResponse, getPhotos, limited } from '../../../../../lib/kartaview/server'

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const pageRaw = new URL(request.url).searchParams.get('page') ?? '1'
  if (!/^\d{1,12}$/.test(id) || !/^[1-9]\d{0,3}$/.test(pageRaw))
    return Response.json({ error: 'invalid_params' }, { status: 400 })
  if (limited(request)) return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '30' } })
  const page = Number(pageRaw)
  try {
    const { data, hasMore } = await getPhotos({ sequenceId: id, page: String(page), itemsPerPage: '50' })
    const body: RoutePage = { frames: parseFrames(data), page, hasMore }
    return Response.json(body)
  } catch (e) {
    return errorResponse(e)
  }
}
