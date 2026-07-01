/**
 * Ripple Forecast engine — a transparent, heuristic estimate of near-term
 * price pressure per commodity. This is an ESTIMATED SIGNAL, not financial
 * advice: it blends recent price momentum with the number/severity of active
 * natural events threatening a commodity's production regions.
 *
 *   expected move ≈ damped 30d momentum
 *                 + (threat pressure × severity × supply elasticity × MAX_SHOCK)
 */

import type { RippleArc } from '@/lib/api'
import { GOODS_CATALOG, type Good } from '@/lib/basket'

/** How much a supply shock tends to move each commodity's price (0..1). */
const ELASTICITY: Record<string, number> = {
  coffee: 0.9,
  cocoa: 0.9,
  'crude oil': 0.6,
  'refined fuel': 0.6,
  'natural gas': 0.8,
  LNG: 0.8,
  wheat: 0.7,
  corn: 0.6,
  rice: 0.75,
  'palm oil': 0.6,
  soybeans: 0.55,
  'sunflower oil': 0.6,
  gold: 0.3,
  copper: 0.5,
  semiconductors: 0.45,
}

/** Max % a supply shock alone is assumed to add over the horizon. */
const MAX_SHOCK = 15
/** How many distinct threatening events count as "full" pressure. */
const THREAT_SATURATION = 12
/** How much of the recent 30d trend carries forward (damped). */
const MOMENTUM_CARRY = 0.35

export type Direction = 'RISING' | 'WATCH' | 'STABLE' | 'EASING'

export type Forecast = {
  good: Good
  direction: Direction
  /** estimated near-term move range, in % */
  low: number
  high: number
  /** midpoint used for aggregation */
  mid: number
  timeframe: string
  /** plain-English driver, e.g. "drought near Brazil (Minas Gerais)" */
  reason: string | null
  threatEvents: number
}

const CATEGORY_WORD: Record<string, string> = {
  wildfires: 'wildfire',
  severeStorms: 'storm',
  volcanoes: 'volcanic activity',
  floods: 'flooding',
  drought: 'drought',
  earthquakes: 'earthquake',
  landslides: 'landslide',
  seaLakeIce: 'ice disruption',
  dustHaze: 'dust & haze',
  tempExtremes: 'extreme heat',
}

/** Best elasticity across the commodities a good maps to. */
function goodElasticity(good: Good): number {
  return Math.max(0.4, ...good.commodities.map((c) => ELASTICITY[c] ?? 0.5))
}

/**
 * Build a forecast for one good from its price quote and the current ripple
 * arcs. `arcs` is the full set; we filter to this good's commodities here so
 * we can also surface the leading threat's category + region as the reason.
 */
export function buildForecast(
  good: Good,
  quote: { change_pct: number } | undefined,
  arcs: RippleArc[],
): Forecast {
  const relevant = arcs.filter((a) => a.commodities.some((c) => good.commodities.includes(c)))

  // Distinct threatening events (arc count double-counts multi-region events).
  const eventIds = new Set(relevant.map((a) => a.event_id))
  const threatEvents = eventIds.size

  const momentum = quote?.change_pct ?? 0
  const elasticity = goodElasticity(good)
  const threatScore = Math.min(1, threatEvents / THREAT_SATURATION)

  const shock = threatScore * elasticity * MAX_SHOCK
  const expected = momentum * MOMENTUM_CARRY + shock

  // Range widens with uncertainty (more shock ⇒ wider band).
  const spread = 2 + shock * 0.5
  const low = expected - spread * 0.5
  const high = expected + spread * 0.5

  let direction: Direction
  if (expected >= 4) direction = 'RISING'
  else if (expected >= 1.5 || threatEvents > 0) direction = 'WATCH'
  else if (expected <= -2) direction = 'EASING'
  else direction = 'STABLE'

  // Leading driver: the threatening event category + its region.
  let reason: string | null = null
  if (relevant.length > 0) {
    const lead = relevant[0] // arcs arrive nearest-first from the API
    const word = CATEGORY_WORD[lead.category_id] ?? 'disruption'
    reason = `${word} near ${lead.region}`
  }

  return {
    good,
    direction,
    low: round(low),
    high: round(high),
    mid: round(expected),
    timeframe: threatEvents > 0 ? '4–8 wks' : '30d trend',
    reason,
    threatEvents,
  }
}

export type CostPressure = {
  pct: number
  direction: 'up' | 'down' | 'flat'
}

/** Aggregate near-term cost pressure across a set of forecasts (equal weight). */
export function costPressure(forecasts: Forecast[]): CostPressure {
  if (forecasts.length === 0) return { pct: 0, direction: 'flat' }
  const avg = forecasts.reduce((s, f) => s + f.mid, 0) / forecasts.length
  const pct = round(avg)
  return { pct, direction: pct > 0.5 ? 'up' : pct < -0.5 ? 'down' : 'flat' }
}

/** Goods to preview when the basket is empty, so the forecast is never blank. */
export const DEFAULT_GOODS: Good[] = GOODS_CATALOG.filter((g) =>
  ['coffee', 'gas', 'bread'].includes(g.id),
)

function round(n: number): number {
  return Math.round(n * 10) / 10
}
