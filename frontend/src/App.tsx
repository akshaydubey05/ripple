import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { fetchEvents, fetchRipples } from '@/lib/api'
import { useRipple } from '@/store'
import { MapView } from '@/components/MapView'
import { Header } from '@/components/Header'
import { FilterBar } from '@/components/FilterBar'
import { EventPanel } from '@/components/EventPanel'
import { CommoditySearch } from '@/components/CommoditySearch'
import { BiggestRipple } from '@/components/BiggestRipple'
import { MyBasket } from '@/components/MyBasket'

export default function App() {
  const queryClient = useQueryClient()
  const categoryFilter = useRipple((s) => s.categoryFilter)
  const commodityFilter = useRipple((s) => s.commodityFilter)

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['events'],
    queryFn: () => fetchEvents({ status: 'open' }),
    refetchInterval: 5 * 60 * 1000, // align with backend cache TTL
  })

  const { data: rippleData } = useQuery({
    queryKey: ['ripples'],
    queryFn: () => fetchRipples({ status: 'open' }),
    refetchInterval: 5 * 60 * 1000,
  })

  const all = data?.features ?? []
  const allArcs = rippleData?.arcs ?? []

  // Event ids whose ripples include the chosen commodity (commodity lens).
  const commodityEventIds = useMemo(() => {
    if (!commodityFilter) return null
    const ids = new Set<string>()
    for (const a of allArcs) if (a.commodities.includes(commodityFilter)) ids.add(a.event_id)
    return ids
  }, [allArcs, commodityFilter])

  const visible = useMemo(() => {
    let v = all
    if (categoryFilter) v = v.filter((f) => f.properties.category_id === categoryFilter)
    if (commodityEventIds) v = v.filter((f) => commodityEventIds.has(f.properties.id))
    return v
  }, [all, categoryFilter, commodityEventIds])

  const visibleArcs = useMemo(() => {
    let a = allArcs
    if (categoryFilter) a = a.filter((x) => x.category_id === categoryFilter)
    if (commodityFilter) a = a.filter((x) => x.commodities.includes(commodityFilter))
    return a
  }, [allArcs, categoryFilter, commodityFilter])

  return (
    <div className="relative h-full w-full grid-texture">
      {/* Map hero (fills everything; chrome floats on top) */}
      <div className="absolute inset-0">
        <MapView features={visible} arcs={visibleArcs} />
      </div>

      <Header
        eventCount={visible.length}
        isFetching={isFetching}
        onRefresh={() => queryClient.invalidateQueries({ queryKey: ['events'] })}
      />

      {/* Commodity lens — top center. On mobile sits below the header row. */}
      <div className="pointer-events-none absolute left-1/2 top-[72px] z-20 -translate-x-1/2 sm:top-4">
        <CommoditySearch arcs={allArcs} />
      </div>

      {/* Biggest Ripple hero — desktop only (too much vertical space on mobile) */}
      {!isLoading && (
        <div className="hidden sm:block">
          <BiggestRipple events={all} arcs={allArcs} />
        </div>
      )}

      {isLoading ? <BootState /> : <FilterBar features={all} />}

      <EventPanel />
      <MyBasket arcs={allArcs} features={all} />
    </div>
  )
}

/** Brutalist boot card shown while the first event fetch is in flight. */
function BootState() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <div className="border-[3px] border-ink bg-panel px-6 py-5 shadow-[10px_10px_0_0_#0a0a0a]">
        <div className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-accent">
          Booting
        </div>
        <div className="mt-2 flex items-center gap-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="h-6 w-3 animate-pulse border-2 border-ink bg-accent"
              style={{ animationDelay: `${i * 120}ms` }}
            />
          ))}
        </div>
        <div className="mt-2 font-mono text-[10px] uppercase tracking-widest text-paper/50">
          Pulling NASA EONET feed…
        </div>
      </div>
    </div>
  )
}
