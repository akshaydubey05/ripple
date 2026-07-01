import { cn } from '@/lib/utils'
import { CATEGORIES } from '@/lib/categories'
import { useRipple } from '@/store'
import type { EventFeature } from '@/lib/api'

/** Chunky brutalist category chips along the bottom. Click to filter the map. */
export function FilterBar({ features }: { features: EventFeature[] }) {
  const { categoryFilter, setCategoryFilter } = useRipple()

  // Count events per category so chips can show live tallies.
  const counts = features.reduce<Record<string, number>>((acc, f) => {
    acc[f.properties.category_id] = (acc[f.properties.category_id] ?? 0) + 1
    return acc
  }, {})

  const present = Object.values(CATEGORIES).filter((c) => counts[c.id] > 0)

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 sm:p-4">
      {/* Mobile: horizontal scroll strip. Desktop: centered wrap. */}
      <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:justify-center sm:overflow-x-visible sm:pb-0">
        <Chip
          active={categoryFilter === null}
          onClick={() => setCategoryFilter(null)}
          swatch="#d8ff00"
          label="All"
          count={features.length}
        />
        {present.map((c) => (
          <Chip
            key={c.id}
            active={categoryFilter === c.id}
            onClick={() => setCategoryFilter(categoryFilter === c.id ? null : c.id)}
            swatch={c.color}
            label={c.label}
            count={counts[c.id]}
          />
        ))}
      </div>
    </div>
  )
}

function Chip({
  active,
  onClick,
  swatch,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  swatch: string
  label: string
  count: number
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'brutal-press inline-flex shrink-0 items-center gap-2 border-[3px] border-ink px-3 py-1.5',
        'font-mono text-xs font-bold uppercase tracking-wide',
        active
          ? 'bg-accent text-ink shadow-[4px_4px_0_0_#0a0a0a]'
          : 'bg-panel text-paper shadow-[4px_4px_0_0_#0a0a0a]',
      )}
    >
      <span className="h-3 w-3 border-2 border-ink" style={{ backgroundColor: swatch }} />
      {label}
      <span
        className={cn(
          'ml-1 border-l-2 border-ink pl-2 tabular-nums',
          active ? 'text-ink' : 'text-paper/60',
        )}
      >
        {count}
      </span>
    </button>
  )
}
