import { cn } from '@/lib/utils'

/** Blocky brutalist skeleton — a hard-edged shimmering block, never a spinner. */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('border-2 border-ink bg-panel-2 animate-pulse', className)}
      {...props}
    />
  )
}
