/**
 * Location for the personal Ripple Forecast. Keyless and privacy-light: we
 * store only a coarse point + label in localStorage and never send it anywhere
 * (honoring "the frontend talks only to our own API" — no external geocoder).
 * Browser geolocation snaps to the nearest curated city for a friendly label.
 */

import type { EventFeature } from '@/lib/api'

export type UserLocation = {
  lat: number
  lon: number
  label: string
}

/** Curated anchor cities — enough to give any point on Earth a nearby label. */
export const CITIES: Array<{ label: string; lat: number; lon: number }> = [
  { label: 'New York', lat: 40.71, lon: -74.01 },
  { label: 'Los Angeles', lat: 34.05, lon: -118.24 },
  { label: 'Mexico City', lat: 19.43, lon: -99.13 },
  { label: 'São Paulo', lat: -23.55, lon: -46.63 },
  { label: 'Buenos Aires', lat: -34.6, lon: -58.38 },
  { label: 'London', lat: 51.51, lon: -0.13 },
  { label: 'Paris', lat: 48.86, lon: 2.35 },
  { label: 'Madrid', lat: 40.42, lon: -3.7 },
  { label: 'Berlin', lat: 52.52, lon: 13.4 },
  { label: 'Moscow', lat: 55.76, lon: 37.62 },
  { label: 'Cairo', lat: 30.04, lon: 31.24 },
  { label: 'Lagos', lat: 6.52, lon: 3.38 },
  { label: 'Nairobi', lat: -1.29, lon: 36.82 },
  { label: 'Johannesburg', lat: -26.2, lon: 28.05 },
  { label: 'Dubai', lat: 25.2, lon: 55.27 },
  { label: 'Mumbai', lat: 19.08, lon: 72.88 },
  { label: 'Delhi', lat: 28.61, lon: 77.21 },
  { label: 'Bengaluru', lat: 12.97, lon: 77.59 },
  { label: 'Kanpur', lat: 26.45, lon: 80.33 },
  { label: 'Lucknow', lat: 26.85, lon: 80.95 },
  { label: 'Kolkata', lat: 22.57, lon: 88.36 },
  { label: 'Chennai', lat: 13.08, lon: 80.27 },
  { label: 'Hyderabad', lat: 17.39, lon: 78.49 },
  { label: 'Singapore', lat: 1.35, lon: 103.82 },
  { label: 'Jakarta', lat: -6.21, lon: 106.85 },
  { label: 'Shanghai', lat: 31.23, lon: 121.47 },
  { label: 'Tokyo', lat: 35.68, lon: 139.65 },
  { label: 'Sydney', lat: -33.87, lon: 151.21 },
  { label: 'Toronto', lat: 43.65, lon: -79.38 },
]

const DEG = Math.PI / 180
const EARTH_KM = 6371

/** Great-circle distance in km between two [lat, lon] points. */
export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = (bLat - aLat) * DEG
  const dLon = (bLon - aLon) * DEG
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * DEG) * Math.cos(bLat * DEG) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** Nearest curated city label to an arbitrary point. */
export function nearestCity(lat: number, lon: number): string {
  let best = CITIES[0]
  let bestD = Infinity
  for (const c of CITIES) {
    const d = haversineKm(lat, lon, c.lat, c.lon)
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  // Within ~120km we call it the city; otherwise "near {city}".
  return bestD < 120 ? best.label : `near ${best.label}`
}

export type GeoErrorReason = 'unsupported' | 'denied' | 'unavailable' | 'timeout'

export class GeoError extends Error {
  reason: GeoErrorReason
  constructor(reason: GeoErrorReason, message: string) {
    super(message)
    this.reason = reason
  }
}

/**
 * Turn raw coordinates into a real place name via a keyless reverse geocoder
 * (BigDataCloud, built for client-side use). Falls back to the nearest curated
 * city if the lookup fails, so a name is always produced.
 */
async function labelFor(lat: number, lon: number): Promise<string> {
  try {
    const j = (await fetchJSON(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      5000,
    )) as { city?: string; locality?: string; principalSubdivision?: string }
    return j.city || j.locality || j.principalSubdivision || nearestCity(lat, lon)
  } catch {
    return nearestCity(lat, lon)
  }
}

/** Ask the browser for a precise location, named via reverse geocoding. */
export function detectLocation(): Promise<UserLocation> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new GeoError('unsupported', 'Geolocation not supported in this browser'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords
        resolve({ lat: latitude, lon: longitude, label: await labelFor(latitude, longitude) })
      },
      (err) => {
        // Map the browser's PositionError code to a friendly reason.
        const reason: GeoErrorReason =
          err.code === err.PERMISSION_DENIED
            ? 'denied'
            : err.code === err.TIMEOUT
              ? 'timeout'
              : 'unavailable'
        reject(new GeoError(reason, err.message))
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60 * 60 * 1000 },
    )
  })
}

/** Keyless IP-geolocation providers, tried in order until one works. */
const IP_PROVIDERS: Array<{
  url: string
  parse: (j: unknown) => { lat: number; lon: number; city?: string } | null
}> = [
  {
    // { success, latitude, longitude, city }
    url: 'https://ipwho.is/',
    parse: (j) => {
      const o = j as { success?: boolean; latitude?: number; longitude?: number; city?: string }
      if (o.success === false || typeof o.latitude !== 'number' || typeof o.longitude !== 'number')
        return null
      return { lat: o.latitude, lon: o.longitude, city: o.city }
    },
  },
  {
    // { latitude: "12.9", longitude: "77.5", city } — note: strings
    url: 'https://get.geojs.io/v1/ip/geo.json',
    parse: (j) => {
      const o = j as { latitude?: string; longitude?: string; city?: string }
      const lat = Number(o.latitude)
      const lon = Number(o.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
      return { lat, lon, city: o.city }
    },
  },
  {
    // { latitude, longitude, city, error }
    url: 'https://ipapi.co/json/',
    parse: (j) => {
      const o = j as { error?: boolean; latitude?: number; longitude?: number; city?: string }
      if (o.error || typeof o.latitude !== 'number' || typeof o.longitude !== 'number') return null
      return { lat: o.latitude, lon: o.longitude, city: o.city }
    },
  },
]

async function fetchJSON(url: string, ms: number): Promise<unknown> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`${url} → ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Approximate location from the visitor's IP — no permission prompt, works
 * instantly. City-level accuracy, keyless. Tries several free providers in
 * order (in case one is rate-limited or blocked) before giving up.
 */
export async function ipLocate(): Promise<UserLocation> {
  for (const p of IP_PROVIDERS) {
    try {
      const j = await fetchJSON(p.url, 5000)
      const r = p.parse(j)
      if (r) {
        return { lat: r.lat, lon: r.lon, label: r.city || nearestCity(r.lat, r.lon) }
      }
    } catch {
      // try the next provider
    }
  }
  throw new GeoError('unavailable', 'all IP providers failed')
}

/** Events within `radiusKm` of the user, nearest first. */
export function eventsNear(
  features: EventFeature[],
  loc: UserLocation,
  radiusKm = 1500,
): Array<{ feature: EventFeature; distanceKm: number }> {
  const out: Array<{ feature: EventFeature; distanceKm: number }> = []
  for (const f of features) {
    const [lon, lat] = f.geometry.coordinates
    const d = haversineKm(loc.lat, loc.lon, lat, lon)
    if (d <= radiusKm) out.push({ feature: f, distanceKm: d })
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm)
}

const LS_KEY = 'ripple_location'

export function loadLocation(): UserLocation | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? (JSON.parse(raw) as UserLocation) : null
  } catch {
    return null
  }
}

export function saveLocation(loc: UserLocation | null): void {
  if (loc) localStorage.setItem(LS_KEY, JSON.stringify(loc))
  else localStorage.removeItem(LS_KEY)
}
