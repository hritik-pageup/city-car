export class ApiError extends Error {
  constructor(public status: number, public retryAfter = 0) { super(String(status)) }
}

export async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new ApiError(res.status, Number(res.headers.get('retry-after')) || 0)
  return res.json()
}

export function describe(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 429) return `Too many requests. Try again in ${e.retryAfter || 60}s.`
    if (e.status === 400) return 'Those coordinates are not valid.'
    return 'Street imagery service is unavailable. Please retry.'
  }
  return 'Something went wrong. Please retry.'
}
