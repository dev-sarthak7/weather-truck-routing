export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE' | 'NO_TRAVEL'
export type Hazard = 'wind' | 'rain' | 'snow'

export interface Checkpoint {
  mile: number
  lat: number
  lon: number
  eta: string
  risk: RiskLevel
  hazards: Record<Hazard, RiskLevel>
  wind_mph: number
  gust_mph: number
  rain_in: number
  snow_in: number
  temperature_f: number
}

export interface Route {
  id: string
  distance_miles: number
  duration_hours: number
  geometry: [number, number][]
  summary: {
    no_travel_miles: number
    severe_miles: number
    high_miles: number
    average_risk: number
  }
  checkpoints: Checkpoint[]
}

export interface Place {
  label: string
  lat: number
  lon: number
}

/** One checkpoint the user is looking at. */
export interface Focus {
  routeId: string
  index: number
}

export interface Plan {
  origin: Place
  destination: Place
  departure: string
  interval_miles: number
  recommended_route_id: string | null
  ranking: string[]
  reasons: string[]
  routes: Route[]
  warnings: string[]
}

export interface TripRequest {
  origin: string
  destination: string
  departure: string
  load_weight_lb: number
  interval_miles: number
}

const FIELD_NAMES: Record<string, string> = {
  origin: 'Origin',
  destination: 'Destination',
  departure: 'Departure',
  load_weight_lb: 'Load weight',
}

function errorMessage(body: unknown): string {
  if (body && typeof body === 'object') {
    if ('detail' in body) return String(body.detail)
    const [field, messages] = Object.entries(body)[0] ?? []
    if (field) return `${FIELD_NAMES[field] ?? field}: ${[messages].flat().join(' ')}`
  }
  return "The server didn't respond. Check that Django is running on port 8000."
}

async function post<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => null)

  const body = await response?.json().catch(() => null)
  if (!response?.ok || !body) throw new Error(errorMessage(body))
  return body as T
}

export const planTrip = (trip: TripRequest) => post<Plan>('/api/routes', trip)

const corridors = new WeakMap<Route, Promise<Corridor>>()

/** Cached per route, so switching back to a route is instant. */
export function loadCorridor(route: Route, departure: string): Promise<Corridor> {
  let pending = corridors.get(route)
  if (!pending) {
    pending = post<Corridor>('/api/corridor', { departure, geometry: route.geometry })
    pending.catch(() => corridors.delete(route)) // allow a retry
    corridors.set(route, pending)
  }
  return pending
}

export type Variable = 'wind' | 'rain' | 'snow'

export interface CorridorPoint extends Record<Variable, number[]> {
  lat: number
  lon: number
}

export interface Corridor {
  spacing: number
  times: string[]
  points: CorridorPoint[]
}

export interface PlaceSuggestion {
  label: string
  subtitle: string
  lat: number
  lon: number
}

const placeCache = new Map<string, PlaceSuggestion[]>()

export async function suggestPlaces(query: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  const key = trimmed.toLowerCase()
  const cached = placeCache.get(key)
  if (cached) return cached

  const response = await fetch(`/api/places?q=${encodeURIComponent(trimmed)}`, { signal }).catch(() => null)
  if (!response?.ok) return []
  const body = (await response.json().catch(() => null)) as { results?: PlaceSuggestion[] } | null
  const results = Array.isArray(body?.results) ? body.results : []
  placeCache.set(key, results)
  return results
}
