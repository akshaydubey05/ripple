import { cn } from '@/lib/utils'

/** A brutalist surface block: thick border + hard offset shadow, zero radius. */
export function Panel({
  className,
  tone = 'dark',
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { tone?: 'dark' | 'paper' | 'accent' }) {
  const tones = {
    dark: 'bg-panel text-paper',
    paper: 'bg-paper text-ink',
    accent: 'bg-accent text-ink',
  } as const
  return (
    <div
      className={cn('border-[3px] border-ink shadow-[6px_6px_0_0_#0a0a0a]', tones[tone], className)}
      {...props}
    />
  )
}
