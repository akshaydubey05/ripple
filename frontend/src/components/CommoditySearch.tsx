import { useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'

import type { RippleArc } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useRipple } from '@/store'

/**
 * Commodity lens — the "why is my coffee expensive?" entry point. Pick a
 * commodity and the map narrows to every event whose ripples threaten it.
 */
export function CommoditySearch({ arcs }: { arcs: RippleArc[] }) {
  const { commodityFilter, setCommodityFilter } = useRipple()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Distinct commodities with how many events each touches.
  const commodities = useMemo(() => {
    const counts = new Map<string, Set<string>>()
    for (const a of arcs) {
      for (const c of a.commodities) {
        if (!counts.has(c)) counts.set(c, new Set())
        counts.get(c)!.add(a.event_id)
      }
    }
    return Array.from(counts.entries())
      .map(([name, ids]) => ({ name, count: ids.size }))
      .sort((a, b) => b.count - a.count)
  }, [arcs])

  const filtered = commodities.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <div className="pointer-events-auto relative">
      {commodityFilter ? (
        <button
          onClick={() => setCommodityFilter(null)}
          className="brutal-press flex items-center gap-2 border-[3px] border-ink bg-accent px-3 py-2 font-mono text-xs font-bold uppercase tracking-wide text-ink shadow-[4px_4px_0_0_#0a0a0a]"
        >
          <Search className="h-4 w-4" strokeWidth={2.5} />
          {commodityFilter}
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
      ) : (
        <button
          onClick={() => {
            setOpen((o) => !o)
            setTimeout(() => inputRef.current?.focus(), 0)
          }}
          className="brutal-press flex items-center gap-2 border-[3px] border-ink bg-panel px-3 py-2 font-mono text-xs font-bold uppercase tracking-wide text-paper shadow-[4px_4px_0_0_#0a0a0a]"
        >
          <Search className="h-4 w-4 text-accent" strokeWidth={2.5} />
          Track a commodity
        </button>
      )}

      {open && !commodityFilter && (
        <div className="absolute left-0 top-full z-40 mt-2 w-72 border-[3px] border-ink bg-panel shadow-[8px_8px_0_0_#0a0a0a]">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. coffee, crude oil…"
            className="w-full border-b-[3px] border-ink bg-panel-2 px-3 py-2 font-mono text-sm text-paper placeholder:text-paper/40 focus:outline-none"
          />
          <div className="max-h-64 overflow-y-auto">
            {filtered.length === 0 && (
              <div className="px-3 py-2 font-mono text-xs text-paper/50">No matches</div>
            )}
            {filtered.map((c) => (
              <button
                key={c.name}
                onClick={() => {
                  setCommodityFilter(c.name)
                  setOpen(false)
                  setQuery('')
                }}
                className={cn(
                  'flex w-full items-center justify-between border-b border-ink/40 px-3 py-2 text-left',
                  'font-mono text-xs uppercase tracking-wide text-paper hover:bg-accent hover:text-ink',
                )}
              >
                <span>{c.name}</span>
                <span className="tabular-nums opacity-60">{c.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
