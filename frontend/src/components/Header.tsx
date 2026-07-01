import { Activity, RefreshCw, ShoppingBasket } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useRipple } from '@/store'

export function Header({
  eventCount,
  isFetching,
  onRefresh,
}: {
  eventCount: number
  isFetching: boolean
  onRefresh: () => void
}) {
  const basketOpen = useRipple((s) => s.basketOpen)
  const toggleBasket = useRipple((s) => s.toggleBasket)

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:gap-4 sm:p-4">
      {/* Brand */}
      <div className="pointer-events-auto flex items-stretch">
        <div className="flex items-center gap-2 border-[3px] border-ink bg-accent px-3 py-2 shadow-[6px_6px_0_0_#0a0a0a] sm:gap-3 sm:px-4 sm:py-3">
          <div className="grid h-7 w-7 place-items-center border-2 border-ink bg-ink sm:h-9 sm:w-9">
            <Activity className="h-4 w-4 text-accent sm:h-5 sm:w-5" strokeWidth={3} />
          </div>
          <div className="leading-none">
            <h1 className="text-xl font-bold uppercase tracking-tight text-ink sm:text-2xl">Ripple</h1>
            {/* subtitle hidden on mobile — too cramped */}
            <p className="mt-1 hidden font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-ink/70 sm:block">
              Event → Impact Map
            </p>
          </div>
        </div>
      </div>

      {/* Counter + actions */}
      <div className="pointer-events-auto flex items-stretch gap-2 sm:gap-3">
        <div className="flex items-center gap-2 border-[3px] border-ink bg-panel px-3 py-2 shadow-[6px_6px_0_0_#0a0a0a] sm:gap-3 sm:px-4">
          <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping bg-accent opacity-75" />
            <span className="relative inline-flex h-2 w-2 bg-accent sm:h-2.5 sm:w-2.5" />
          </span>
          <div className="leading-none">
            <div className="font-mono text-xl font-extrabold tabular-nums text-paper sm:text-2xl">
              {eventCount.toString().padStart(3, '0')}
            </div>
            {/* "Live Events" label hidden on mobile */}
            <div className="mt-0.5 hidden font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-paper/50 sm:block">
              Live Events
            </div>
          </div>
        </div>

        <Button
          variant="paper"
          size="icon"
          onClick={onRefresh}
          aria-label="Refresh events"
          title="Refresh events"
        >
          <RefreshCw className={isFetching ? 'h-5 w-5 animate-spin' : 'h-5 w-5'} strokeWidth={2.5} />
        </Button>

        <Button
          variant={basketOpen ? 'accent' : 'paper'}
          size="icon"
          onClick={toggleBasket}
          aria-label="My Basket"
          title="My Basket — personal price watch"
        >
          <ShoppingBasket className="h-5 w-5" strokeWidth={2.5} />
        </Button>
      </div>
    </header>
  )
}
