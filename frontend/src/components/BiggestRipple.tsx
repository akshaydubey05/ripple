import { useMemo, useRef } from 'react'
import { toPng } from 'html-to-image'
import { Zap, Share2, ArrowRight } from 'lucide-react'

import type { EventFeature, RippleArc } from '@/lib/api'
import { categoryMeta } from '@/lib/categories'
import { useRipple } from '@/store'

type Biggest = {
  event: EventFeature
  commodities: string[]
  regions: string[]
} | null

/** "Today's biggest ripple" — the event whose ripples touch the most commodities. */
function computeBiggest(events: EventFeature[], arcs: RippleArc[]): Biggest {
  if (events.length === 0 || arcs.length === 0) return null
  const byEvent = new Map<string, { commodities: Set<string>; regions: Set<string> }>()
  for (const a of arcs) {
    if (!byEvent.has(a.event_id)) byEvent.set(a.event_id, { commodities: new Set(), regions: new Set() })
    const e = byEvent.get(a.event_id)!
    a.commodities.forEach((c) => e.commodities.add(c))
    e.regions.add(a.region)
  }

  let best: { id: string; commodities: string[]; regions: string[] } | null = null
  for (const [id, agg] of byEvent) {
    if (!best || agg.commodities.size > best.commodities.length) {
      best = { id, commodities: [...agg.commodities], regions: [...agg.regions] }
    }
  }
  if (!best) return null
  const event = events.find((e) => e.properties.id === best!.id)
  if (!event) return null
  return { event, commodities: best.commodities, regions: best.regions }
}

export function BiggestRipple({ events, arcs }: { events: EventFeature[]; arcs: RippleArc[] }) {
  const select = useRipple((s) => s.select)
  const cardRef = useRef<HTMLDivElement>(null)
  const biggest = useMemo(() => computeBiggest(events, arcs), [events, arcs])

  if (!biggest) return null
  const { event, commodities, regions } = biggest
  const meta = categoryMeta(event.properties.category_id)

  async function share() {
    if (!cardRef.current) return
    try {
      const dataUrl = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true })
      const a = document.createElement('a')
      a.download = 'ripple-of-the-day.png'
      a.href = dataUrl
      a.click()
    } catch {
      /* image export is best-effort */
    }
  }

  return (
    <div className="pointer-events-auto absolute left-4 top-28 z-20 w-[min(88vw,320px)]">
      <div className="border-[3px] border-ink bg-panel shadow-[6px_6px_0_0_#0a0a0a]">
        <div className="flex items-center gap-2 border-b-[3px] border-ink bg-accent px-3 py-1.5">
          <Zap className="h-4 w-4 text-ink" strokeWidth={3} />
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-ink">
            Today&apos;s Biggest Ripple
          </span>
        </div>
        <div className="p-3">
          <h3 className="line-clamp-2 font-display text-lg font-bold uppercase leading-tight text-paper">
            {event.properties.title}
          </h3>
          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-paper/70">
            <span className="inline-block h-2.5 w-2.5 border border-paper/40" style={{ backgroundColor: meta.color }} />
            {meta.label}
          </div>
          <p className="mt-2 font-mono text-sm font-bold text-accent">
            → {commodities.length} commodities · {regions.length} regions
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => select(event.properties.id)}
              className="brutal-press flex flex-1 items-center justify-center gap-1 border-2 border-ink bg-accent px-2 py-1.5 font-mono text-xs font-bold uppercase text-ink shadow-[3px_3px_0_0_#0a0a0a]"
            >
              Trace <ArrowRight className="h-3.5 w-3.5" strokeWidth={3} />
            </button>
            <button
              onClick={share}
              aria-label="Download share card"
              className="brutal-press flex items-center justify-center gap-1 border-2 border-ink bg-paper px-2 py-1.5 font-mono text-xs font-bold uppercase text-ink shadow-[3px_3px_0_0_#0a0a0a]"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={2.5} /> Share
            </button>
          </div>
        </div>
      </div>

      {/* Off-screen share card rendered to PNG on demand. */}
      <div className="pointer-events-none fixed -left-[9999px] top-0">
        <div
          ref={cardRef}
          style={{ width: 600, height: 315, background: '#0e1014', border: '6px solid #0a0a0a', fontFamily: 'JetBrains Mono, monospace' }}
          className="relative flex flex-col justify-between p-6"
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-3xl font-bold uppercase text-accent">Ripple</span>
            <span className="font-mono text-xs uppercase tracking-widest text-paper/50">
              Event → Impact
            </span>
          </div>
          <div>
            <div
              className="mb-2 inline-block px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-widest text-ink"
              style={{ backgroundColor: meta.color }}
            >
              {meta.label}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase leading-none text-paper">
              {event.properties.title}
            </h2>
            <p className="mt-3 font-mono text-lg font-bold text-accent">
              → threatens {commodities.length} commodities across {regions.length} regions
            </p>
            <p className="mt-1 font-mono text-sm text-paper/60">
              {commodities.slice(0, 6).join(' · ').toUpperCase()}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
