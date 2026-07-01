/** Typed client for the Ripple Go API. The frontend talks ONLY to this API. */

export type EventProperties = {
  id: string
  title: string
  category_id: string
  category_title: string
  source: string
  magnitude: number
  status: string
  link: string | null
  event_date: string | null
  impact_summary: string | null
}

export type EventFeature = {
  type: 'Feature'
  geometry: { type: 'Point'; coordinates: [number, number] }
  properties: EventProperties
}

export type FeatureCollection = {
  type: 'FeatureCollection'
  features: EventFeature[]
}

export type EventDetail = EventProperties & {
  longitude: number
  latitude: number
  description?: string
  updated_at?: string
}

// In dev, Vite proxies /api -> :8080. In prod, set VITE_API_BASE to the deployed API.
const API_BASE = import.meta.env.VITE_API_BASE ?? ''

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`)
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`)
  return res.json() as Promise<T>
}

export function fetchEvents(params?: { category?: string; status?: string }): Promise<FeatureCollection> {
  const q = new URLSearchParams()
  if (params?.category) q.set('category', params.category)
  q.set('status', params?.status ?? 'open')
  q.set('limit', '2000')
  return getJSON<FeatureCollection>(`/api/events?${q.toString()}`)
}

export function fetchEvent(id: string): Promise<EventDetail> {
  return getJSON<EventDetail>(`/api/events/${encodeURIComponent(id)}`)
}

export type RippleArc = {
  event_id: string
  category_id: string
  source: [number, number] // [lon, lat] — the event
  target: [number, number] // [lon, lat] — affected region
  region: string
  commodities: string[]
  ticker?: string
  distance_km: number
}

export function fetchRipples(params?: { status?: string }): Promise<{ arcs: RippleArc[] }> {
  const q = new URLSearchParams()
  q.set('status', params?.status ?? 'open')
  return getJSON<{ arcs: RippleArc[] }>(`/api/ripples?${q.toString()}`)
}

export type Quote = {
  ticker: string
  last: number
  change_pct: number
  series: number[]
}

export function fetchPrices(tickers: string[]): Promise<Record<string, Quote>> {
  if (tickers.length === 0) return Promise.resolve({})
  const q = new URLSearchParams({ tickers: tickers.join(',') })
  return getJSON<Record<string, Quote>>(`/api/prices?${q.toString()}`)
}
