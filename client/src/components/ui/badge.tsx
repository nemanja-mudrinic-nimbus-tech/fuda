import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'

const badgeVariants = cva(
  'group/badge inline-flex h-5 w-fit max-w-40 min-w-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border px-2 py-0.5 text-2xs font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3! [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        neutral: 'border-border text-muted-foreground',
        active: 'border-primary/40 bg-primary/10 text-primary',
        pass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
        warn: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
        fail: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
        link: 'border-border text-primary',
      },
      interactive: {
        true: '',
      },
    },
    compoundVariants: [
      {
        variant: 'neutral',
        interactive: true,
        className: 'hover:border-foreground/20 hover:text-foreground',
      },
      {
        variant: 'link',
        interactive: true,
        className: 'hover:border-foreground/20',
      },
    ],
    defaultVariants: {
      variant: 'neutral',
    },
  },
)

function Badge({
  variant = 'neutral',
  interactive,
  asChild = false,
  ...props
}: Omit<React.ComponentProps<'span'>, 'className' | 'style'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span'

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={badgeVariants({ variant, interactive })}
      {...props}
    />
  )
}

export { Badge }
