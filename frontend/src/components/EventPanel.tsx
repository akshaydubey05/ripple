import { AnimatePresence, motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { X, ExternalLink, MapPin, CalendarDays, TrendingUp, TrendingDown } from 'lucide-react'

import { fetchEvent, fetchRipples, fetchPrices } from '@/lib/api'
import { categoryMeta } from '@/lib/categories'
import { tickerLabel } from '@/lib/tickers'
import { useRipple } from '@/store'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Sparkline } from '@/components/Sparkline'

export function EventPanel() {
  const { selectedId, select } = useRipple()

  return (
    <AnimatePresence>
      {selectedId && <PanelBody key={selectedId} id={selectedId} onClose={() => select(null)} />}
    </AnimatePresence>
  )
}

function PanelBody({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['event', id],
    queryFn: () => fetchEvent(id),
  })

  // Reuse the cached ripples query; derive this event's affected commodities/regions.
  const { data: rippleData } = useQuery({
    queryKey: ['ripples'],
    queryFn: () => fetchRipples({ status: 'open' }),
  })
  const eventArcs = (rippleData?.arcs ?? []).filter((a) => a.event_id === id)
  const commodities = Array.from(new Set(eventArcs.flatMap((a) => a.commodities)))
  const regions = Array.from(new Set(eventArcs.map((a) => a.region)))

  // Distinct market tickers among the affected regions → live price trends.
  const tickers = Array.from(new Set(eventArcs.map((a) => a.ticker).filter(Boolean) as string[]))
  const { data: prices } = useQuery({
    queryKey: ['prices', tickers],
    queryFn: () => fetchPrices(tickers),
    enabled: tickers.length > 0,
  })
  const quotes = Object.values(prices ?? {})

  const meta = categoryMeta(data?.category_id)
  const Icon = meta.icon

  return (
    <motion.aside
      initial={{ x: 64, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 64, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className="absolute right-3 left-3 top-[72px] bottom-[80px] z-30 flex flex-col border-[3px] border-ink bg-panel shadow-[10px_10px_0_0_#0a0a0a] sm:left-auto sm:right-4 sm:top-24 sm:bottom-24 sm:w-[min(92vw,400px)]"
      role="dialog"
      aria-label="Event details"
    >
      {/* Header strip — category color */}
      <div
        className="flex items-center justify-between border-b-[3px] border-ink px-4 py-3"
        style={{ backgroundColor: meta.color }}
      >
        <div className="flex items-center gap-2 text-ink">
          <Icon className="h-5 w-5" strokeWidth={2.75} />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.15em]">
            {meta.label}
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

      <div className="flex-1 overflow-y-auto p-4">
        {isLoading && <LoadingState />}
        {isError && (
          <p className="font-mono text-sm text-hot">Failed to load event. Try another.</p>
        )}
        {data && (
          <div className="space-y-5">
            <h2 className="text-2xl font-bold uppercase leading-tight text-paper">{data.title}</h2>

            <div className="flex flex-wrap gap-2">
              <Badge swatch={meta.color}>{data.status}</Badge>
              {data.magnitude > 0 && <Badge>M {data.magnitude.toFixed(1)}</Badge>}
              {data.event_date && (
                <Badge>
                  <CalendarDays className="h-3 w-3" strokeWidth={2.5} />
                  {new Date(data.event_date).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </Badge>
              )}
              <Badge>
                <MapPin className="h-3 w-3" strokeWidth={2.5} />
                {data.latitude.toFixed(1)}, {data.longitude.toFixed(1)}
              </Badge>
              {data.source && <Badge>{data.source.toUpperCase()}</Badge>}
            </div>

            {data.description && (
              <p className="font-mono text-sm leading-relaxed text-paper/80">{data.description}</p>
            )}

            {/* Ripple impact — AI/template explainer + commodities (Phase 3) */}
            <div className="border-[3px] border-ink bg-accent p-3 text-ink shadow-[4px_4px_0_0_#0a0a0a]">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em]">
                Ripple Impact
              </div>
              <p className="mt-1 font-mono text-sm font-medium leading-snug">
                {data.impact_summary
                  ? data.impact_summary
                  : commodities.length > 0
                    ? `May disrupt ${commodities.length} commodities across ${regions.length} regions.`
                    : 'No major production regions within range — limited commodity ripple.'}
              </p>
              {commodities.length > 0 && (
                <>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {commodities.map((c) => (
                      <span
                        key={c}
                        className="border-2 border-ink bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-ink/70">
                    Regions: {regions.join(' · ')}
                  </p>
                </>
              )}
            </div>

            {/* Live commodity price trends (Phase 3) */}
            {quotes.length > 0 && (
              <div className="space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-paper/60">
                  Market Trend · 30d
                </div>
                {quotes.map((q) => {
                  const up = q.change_pct >= 0
                  return (
                    <div
                      key={q.ticker}
                      className="flex items-center justify-between gap-2 border-2 border-ink bg-panel-2 p-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-bold uppercase text-paper">
                          {tickerLabel(q.ticker)}
                        </div>
                        <div className="font-mono text-[10px] text-paper/50 tabular-nums">
                          {q.last.toLocaleString()}
                        </div>
                      </div>
                      <Sparkline series={q.series} color={up ? '#ff3b30' : '#34d399'} />
                      <div
                        className={`flex items-center gap-0.5 font-mono text-xs font-bold tabular-nums ${
                          up ? 'text-hot' : 'text-emerald-400'
                        }`}
                      >
                        {up ? (
                          <TrendingUp className="h-3.5 w-3.5" strokeWidth={2.5} />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5" strokeWidth={2.5} />
                        )}
                        {up ? '+' : ''}
                        {q.change_pct.toFixed(1)}%
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {data.link && (
              <a href={data.link} target="_blank" rel="noreferrer" className="block">
                <Button variant="paper" size="md" className="w-full">
                  Source <ExternalLink className="h-4 w-4" strokeWidth={2.5} />
                </Button>
              </a>
            )}
          </div>
        )}
      </div>
    </motion.aside>
  )
}

function LoadingState() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-3/4" />
      <div className="flex gap-2">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-24" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  )
}
