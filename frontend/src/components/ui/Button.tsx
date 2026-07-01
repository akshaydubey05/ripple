import { forwardRef } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const button = cva(
  'inline-flex items-center justify-center gap-2 font-mono font-bold uppercase tracking-wide ' +
    'border-[3px] border-ink select-none brutal-press cursor-pointer disabled:opacity-50 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        accent: 'bg-accent text-ink shadow-[6px_6px_0_0_#0a0a0a]',
        paper: 'bg-paper text-ink shadow-[6px_6px_0_0_#0a0a0a]',
        dark: 'bg-panel text-paper shadow-[6px_6px_0_0_#0a0a0a]',
        hot: 'bg-hot text-paper shadow-[6px_6px_0_0_#0a0a0a]',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-11 px-5 text-sm',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'paper', size: 'md' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof button> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(button({ variant, size }), className)} {...props} />
  ),
)
Button.displayName = 'Button'
