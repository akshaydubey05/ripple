import { cn } from '@/lib/utils'

/** Boxy monospace tag with a thick border. Optional left color swatch. */
export function Badge({
  className,
  swatch,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { swatch?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border-2 border-ink bg-paper px-2 py-0.5',
        'font-mono text-[11px] font-bold uppercase tracking-wider text-ink',
        className,
      )}
      {...props}
    >
      {swatch && (
        <span
          className="inline-block h-2.5 w-2.5 border border-ink"
          style={{ backgroundColor: swatch }}
        />
      )}
      {children}
    </span>
  )
}
