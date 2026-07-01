import { useState, useMemo, useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { toPng } from 'html-to-image'
import {
  X,
  ShoppingBasket,
  Plus,
  Minus,
  TrendingUp,
  TrendingDown,
  MapPin,
  Navigation,
  Share2,
} from 'lucide-react'

import { fetchPrices, type RippleArc, type EventFeature } from '@/lib/api'
import { GOODS_CATALOG, loadBasket, saveBasket, type Good } from '@/lib/basket'
import {
  buildForecast,
  costPressure,
  DEFAULT_GOODS,
  type Direction,
  type Forecast,
} from '@/lib/forecast'
import {
  loadLocation,
  saveLocation,
  detectLocation,
  ipLocate,
  eventsNear,
  CITIES,
  GeoError,
  type GeoErrorReason,
  type UserLocation,
} from '@/lib/location'
import { useRipple } from '@/store'
import { Sparkline } from '@/components/Sparkline'

const DIR_CFG: Record<Direction, { symbol: string; label: string; chip: string }> = {
  RISING: { symbol: '▲', label: 'RISING', chip: 'bg-hot text-paper' },
  WATCH:  { symbol: '⚠', label: 'WATCH',  chip: 'bg-accent text-ink' },
  STABLE: { symbol: '●', label: 'STABLE', chip: 'bg-panel-2 text-paper/60 border-2 border-ink' },
  EASING: { symbol: '▼', label: 'EASING', chip: 'bg-emerald-500 text-ink' },
}

export function MyBasket({ arcs, features }: { arcs: RippleArc[]; features: EventFeature[] }) {
  const basketOpen = useRipple((s) => s.basketOpen)
  const toggleBasket = useRipple((s) => s.toggleBasket)

  return (
    <AnimatePresence>
      {basketOpen && (
        <BasketPanel key="basket" arcs={arcs} features={features} onClose={toggleBasket} />
      )}
    </AnimatePresence>
  )
}

function BasketPanel({
  arcs,
  features,
  onClose,
}: {
  arcs: RippleArc[]
  features: EventFeature[]
  onClose: () => void
}) {
  const [ids, setIds] = useState<string[]>(loadBasket)
  const [loc, setLoc] = useState<UserLocation | null>(loadLocation)
  const [locating, setLocating] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [geoErr, setGeoErr] = useState<GeoErrorReason | null>(null)

  function toggle(id: string) {
    setIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      saveBasket(next)
      return next
    })
  }

  function setLocation(next: UserLocation | null) {
    setLoc(next)
    saveLocation(next)
  }

  // Precise GPS (needs a permission prompt) — the "Precise" button. If GPS
  // fails (e.g. macOS Location Services off), fall back to approximate IP,
  // then to the manual picker, rather than stranding the user.
  async function detect() {
    setLocating(true)
    setGeoErr(null)
    try {
      setLocation(await detectLocation())
    } catch (gpsErr) {
      try {
        setLocation(await ipLocate())
      } catch {
        setGeoErr(gpsErr instanceof GeoError ? gpsErr.reason : 'unavailable')
        setPickerOpen(true)
      }
    } finally {
      setLocating(false)
    }
  }

  // On first open with no saved location: ask for precise GPS (exact city via
  // reverse geocode). If denied/unavailable, silently fall back to approximate
  // IP location, then finally to the manual picker.
  const autoTried = useRef(false)
  useEffect(() => {
    if (autoTried.current || loc) return
    autoTried.current = true
    setLocating(true)
    setGeoErr(null)
    detectLocation()
      .then((l) => setLocation(l))
      .catch(() =>
        ipLocate()
          .then((l) => setLocation(l))
          .catch((e) => {
            setGeoErr(e instanceof GeoError ? e.reason : 'unavailable')
            setPickerOpen(true)
          }),
      )
      .finally(() => setLocating(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tracked = GOODS_CATALOG.filter((g) => ids.includes(g.id))
  const available = GOODS_CATALOG.filter((g) => !ids.includes(g.id))
  const isEmpty = tracked.length === 0

  // Forecast the tracked goods, or a default trio so it's never blank.
  const shownGoods = isEmpty ? DEFAULT_GOODS : tracked
  const tickers = shownGoods.map((g) => g.ticker)

  const { data: prices } = useQuery({
    queryKey: ['prices', tickers],
    queryFn: () => fetchPrices(tickers),
    enabled: tickers.length > 0,
  })

  const forecasts = useMemo(
    () => shownGoods.map((g) => buildForecast(g, prices?.[g.ticker], arcs)),
    [shownGoods, prices, arcs],
  )
  const pressure = useMemo(() => costPressure(forecasts), [forecasts])

  const near = useMemo(
    () => (loc ? eventsNear(features, loc) : []),
    [features, loc],
  )
  // Distinct events threatening anything in the basket.
  const basketThreatCount = useMemo(() => {
    const cs = new Set(shownGoods.flatMap((g) => g.commodities))
    const ids = new Set<string>()
    for (const a of arcs) if (a.commodities.some((c) => cs.has(c))) ids.add(a.event_id)
    return ids.size
  }, [shownGoods, arcs])

  return (
    <motion.aside
      initial={{ x: 64, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 64, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className="absolute right-3 left-3 top-[72px] bottom-[80px] z-30 flex flex-col border-[3px] border-ink bg-panel shadow-[10px_10px_0_0_#0a0a0a] sm:left-auto sm:right-4 sm:top-24 sm:bottom-24 sm:w-[min(92vw,400px)]"
      role="dialog"
      aria-label="Ripple Forecast"
    >
      {/* Header strip */}
      <div className="flex items-center justify-between border-b-[3px] border-ink bg-accent px-4 py-3">
        <div className="flex items-center gap-2 text-ink">
          <ShoppingBasket className="h-5 w-5" strokeWidth={2.75} />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em]">
            Ripple Forecast
          </span>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="brutal-press grid h-8 w-8 place-items-center border-2 border-ink bg-paper text-ink shadow-[3px_3px_0_0_#0a0a0a]"
        >
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="space-y-3 p-3">
          {/* Cost pressure headline */}
          <CostPressureCard
            pressure={pressure}
            forecasts={forecasts}
            loc={loc}
            basketThreatCount={basketThreatCount}
            isPreview={isEmpty}
          />

          {/* Location control */}
          <LocationRow
            loc={loc}
            near={near.length}
            locating={locating}
            geoErr={geoErr}
            pickerOpen={pickerOpen}
            onDetect={detect}
            onOpenPicker={() => setPickerOpen((v) => !v)}
            onPick={(c) => {
              setLocation({ lat: c.lat, lon: c.lon, label: c.label })
              setPickerOpen(false)
            }}
            onClear={() => setLocation(null)}
          />

          {isEmpty && (
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper/40">
              Preview · add goods below to personalize
            </p>
          )}

          {/* Forecast cards */}
          {forecasts.map((f) => (
            <GoodCard
              key={f.good.id}
              forecast={f}
              quote={prices?.[f.good.ticker]}
              removable={!isEmpty}
              onRemove={() => toggle(f.good.id)}
            />
          ))}

          {/* Add-more grid */}
          {available.length > 0 && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-paper/40">
                {isEmpty ? 'Quick add' : 'Add more'}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {available.map((g) => (
                  <AddButton key={g.id} good={g} onAdd={() => toggle(g.id)} />
                ))}
              </div>
            </div>
          )}

          <p className="pt-1 font-mono text-[9px] leading-relaxed text-paper/30">
            Estimated signal from live events + 30d price trend. Not financial advice.
          </p>
        </div>
      </div>
    </motion.aside>
  )
}

function CostPressureCard({
  pressure,
  forecasts,
  loc,
  basketThreatCount,
  isPreview,
}: {
  pressure: { pct: number; direction: 'up' | 'down' | 'flat' }
  forecasts: Forecast[]
  loc: UserLocation | null
  basketThreatCount: number
  isPreview: boolean
}) {
  const up = pressure.direction === 'up'
  const down = pressure.direction === 'down'
  const arrow = up ? '▲' : down ? '▼' : '■'
  const tone = up ? 'text-hot' : down ? 'text-emerald-400' : 'text-paper'

  async function share() {
    const el = document.getElementById('ripple-forecast-card')
    if (!el) return
    try {
      const dataUrl = await toPng(el, { pixelRatio: 2, cacheBust: true })
      const a = document.createElement('a')
      a.download = 'my-cost-pressure.png'
      a.href = dataUrl
      a.click()
    } catch {
      /* best-effort */
    }
  }

  return (
    <div className="border-[3px] border-ink bg-panel-2 p-3 shadow-[4px_4px_0_0_#0a0a0a]">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-paper/50">
          Near-term cost pressure
        </span>
        <button
          onClick={share}
          aria-label="Share my cost pressure"
          className="brutal-press flex items-center gap-1 border-2 border-ink bg-paper px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink shadow-[2px_2px_0_0_#0a0a0a]"
        >
          <Share2 className="h-3 w-3" strokeWidth={2.5} /> Share
        </button>
      </div>
      <div className={`mt-1 flex items-baseline gap-2 font-mono font-extrabold tabular-nums ${tone}`}>
        <span className="text-4xl">
          {arrow} {pressure.pct > 0 ? '+' : ''}
          {pressure.pct.toFixed(1)}%
        </span>
      </div>
      <p className="mt-1 font-mono text-[11px] text-paper/60">
        across {forecasts.length} {isPreview ? 'everyday' : 'tracked'} good
        {forecasts.length !== 1 ? 's' : ''}
        {basketThreatCount > 0 && (
          <>
            {' · '}
            <span className="font-bold text-hot">{basketThreatCount} live threats</span>
          </>
        )}
      </p>

      {/* Off-screen shareable card */}
      <ShareCard pressure={pressure} forecasts={forecasts} loc={loc} />
    </div>
  )
}

function ShareCard({
  pressure,
  forecasts,
  loc,
}: {
  pressure: { pct: number; direction: 'up' | 'down' | 'flat' }
  forecasts: Forecast[]
  loc: UserLocation | null
}) {
  const up = pressure.direction === 'up'
  const down = pressure.direction === 'down'
  const arrow = up ? '▲' : down ? '▼' : '■'
  const color = up ? '#ff3b30' : down ? '#34d399' : '#f4f3ec'
  const top = [...forecasts].sort((a, b) => Math.abs(b.mid) - Math.abs(a.mid)).slice(0, 3)

  return (
    <div className="pointer-events-none fixed -left-[9999px] top-0">
      <div
        id="ripple-forecast-card"
        style={{
          width: 600,
          height: 315,
          background: '#0e1014',
          border: '6px solid #0a0a0a',
          fontFamily: 'JetBrains Mono, monospace',
        }}
        className="relative flex flex-col justify-between p-6"
      >
        <div className="flex items-center justify-between">
          <span className="font-display text-3xl font-bold uppercase text-accent">Ripple</span>
          <span className="font-mono text-xs uppercase tracking-widest text-paper/50">
            {loc ? loc.label : 'My Cost Pressure'}
          </span>
        </div>
        <div>
          <div className="font-mono text-xs uppercase tracking-[0.25em] text-paper/50">
            Near-term cost pressure
          </div>
          <div
            className="font-mono text-6xl font-extrabold tabular-nums"
            style={{ color }}
          >
            {arrow} {pressure.pct > 0 ? '+' : ''}
            {pressure.pct.toFixed(1)}%
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {top.map((f) => (
              <span
                key={f.good.id}
                className="border-2 border-paper/30 px-2 py-0.5 font-mono text-sm text-paper"
              >
                {f.good.emoji} {f.good.name} {f.mid > 0 ? '+' : ''}
                {f.mid}%
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const GEO_MSG: Record<GeoErrorReason, string> = {
  denied: 'Location blocked — allow it in your browser, or pick a city',
  unavailable: "Couldn't locate you (check macOS Location access for your browser)",
  timeout: 'Location timed out — retry, or pick a city',
  unsupported: 'Your browser has no location — pick a city',
}

function LocationRow({
  loc,
  near: nearCount,
  locating,
  geoErr,
  pickerOpen,
  onDetect,
  onOpenPicker,
  onPick,
  onClear,
}: {
  loc: UserLocation | null
  near: number
  locating: boolean
  geoErr: GeoErrorReason | null
  pickerOpen: boolean
  onDetect: () => void
  onOpenPicker: () => void
  onPick: (c: { label: string; lat: number; lon: number }) => void
  onClear: () => void
}) {
  return (
    <div className="border-2 border-ink bg-panel-2">
      <div className="flex items-center gap-2 p-2">
        <MapPin className="h-4 w-4 shrink-0 text-accent" strokeWidth={2.5} />
        {loc ? (
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-xs font-bold uppercase text-paper">
              {loc.label}
            </div>
            <div className="font-mono text-[10px] text-paper/50">
              {nearCount > 0 ? (
                <span className="font-bold text-hot">{nearCount} events near you</span>
              ) : (
                'no active events nearby'
              )}
            </div>
          </div>
        ) : locating ? (
          <span className="min-w-0 flex-1 font-mono text-[11px] text-accent">
            Locating you…
          </span>
        ) : geoErr ? (
          <span className="min-w-0 flex-1 font-mono text-[10px] leading-tight text-paper/60">
            {GEO_MSG[geoErr]}
          </span>
        ) : (
          <span className="min-w-0 flex-1 font-mono text-[11px] text-paper/60">
            Allow location, or pick a city
          </span>
        )}

        {loc ? (
          <button
            onClick={onClear}
            className="brutal-press border-2 border-ink bg-paper px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink shadow-[2px_2px_0_0_#0a0a0a]"
          >
            Clear
          </button>
        ) : (
          <>
            <button
              onClick={onDetect}
              disabled={locating}
              className="brutal-press flex items-center gap-1 border-2 border-ink bg-accent px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink shadow-[2px_2px_0_0_#0a0a0a] disabled:opacity-60"
            >
              <Navigation className={locating ? 'h-3 w-3 animate-pulse' : 'h-3 w-3'} strokeWidth={2.5} />
              {locating ? '…' : 'Precise'}
            </button>
            <button
              onClick={onOpenPicker}
              className="brutal-press border-2 border-ink bg-paper px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink shadow-[2px_2px_0_0_#0a0a0a]"
            >
              Pick
            </button>
          </>
        )}
      </div>

      {pickerOpen && (
        <div className="max-h-40 overflow-y-auto border-t-2 border-ink p-1.5">
          <div className="grid grid-cols-2 gap-1">
            {CITIES.map((c) => (
              <button
                key={c.label}
                onClick={() => onPick(c)}
                className="border border-ink/40 bg-panel px-2 py-1 text-left font-mono text-[10px] uppercase text-paper hover:bg-panel-2"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function GoodCard({
  forecast,
  quote,
  removable,
  onRemove,
}: {
  forecast: Forecast
  quote: { last: number; change_pct: number; series: number[] } | undefined
  removable: boolean
  onRemove: () => void
}) {
  const { good } = forecast
  const up = (quote?.change_pct ?? 0) >= 0
  const cfg = DIR_CFG[forecast.direction]

  return (
    <div className="border-[3px] border-ink bg-panel-2 shadow-[4px_4px_0_0_#0a0a0a]">
      <div className="flex items-center gap-3 p-2.5">
        <span className="text-2xl leading-none">{good.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-bold uppercase text-paper">{good.name}</span>
            <span
              className={`shrink-0 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.15em] ${cfg.chip}`}
            >
              {cfg.symbol} {cfg.label}
            </span>
          </div>
          {/* Forecast line — the headline of this feature */}
          <div className="mt-0.5 font-mono text-[11px] font-bold text-accent">
            likely {fmtRange(forecast.low, forecast.high)} · {forecast.timeframe}
          </div>
          {forecast.reason && (
            <div className="mt-0.5 truncate font-mono text-[10px] text-paper/50">
              {forecast.reason}
            </div>
          )}
        </div>
        {removable && (
          <button
            onClick={onRemove}
            aria-label={`Remove ${good.name}`}
            className="brutal-press grid h-6 w-6 shrink-0 place-items-center border-2 border-ink bg-paper text-ink shadow-[2px_2px_0_0_#0a0a0a]"
          >
            <Minus className="h-3 w-3" strokeWidth={3} />
          </button>
        )}
      </div>

      {quote ? (
        <div className="flex items-center justify-between gap-2 border-t-2 border-ink px-2.5 py-1.5">
          <span className="font-mono text-xs tabular-nums text-paper/60">
            {quote.last.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </span>
          <Sparkline series={quote.series} color={up ? '#ff3b30' : '#34d399'} width={80} height={22} />
          <div
            className={`flex items-center gap-0.5 font-mono text-xs font-bold tabular-nums ${
              up ? 'text-hot' : 'text-emerald-400'
            }`}
          >
            {up ? (
              <TrendingUp className="h-3 w-3" strokeWidth={2.5} />
            ) : (
              <TrendingDown className="h-3 w-3" strokeWidth={2.5} />
            )}
            {up ? '+' : ''}
            {quote.change_pct.toFixed(1)}%
            <span className="ml-1 font-normal text-paper/30">30d</span>
          </div>
        </div>
      ) : (
        <div className="border-t-2 border-ink px-2.5 py-1 font-mono text-[10px] text-paper/30">
          Loading price…
        </div>
      )}
    </div>
  )
}

/** Format an estimated move range cleanly, handling ranges that straddle zero. */
function fmtRange(low: number, high: number): string {
  if (low >= 0) return `+${low}–${high}%`
  if (high <= 0) return `${low}–${high}%`
  return `${low}% to +${high}%` // straddles zero
}

function AddButton({ good, onAdd }: { good: Good; onAdd: () => void }) {
  return (
    <button
      onClick={onAdd}
      className="brutal-press flex items-center gap-2 border-2 border-ink bg-panel px-2 py-2 font-mono text-xs font-bold uppercase text-paper shadow-[3px_3px_0_0_#0a0a0a] hover:bg-panel-2"
    >
      <span className="text-base leading-none">{good.emoji}</span>
      <div className="min-w-0 text-left">
        <div className="truncate text-xs">{good.name}</div>
        <div className="truncate text-[9px] font-normal normal-case text-paper/40">
          {good.description}
        </div>
      </div>
      <Plus className="ml-auto h-3 w-3 shrink-0 text-accent" strokeWidth={3} />
    </button>
  )
}
