import { ChevronDown } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { SavingDot } from '@/components/atoms/SavingDot'

export function ValueLine({ children }: { children: ReactNode }) {
  return <span className="flex min-h-7 max-w-full min-w-0 items-center gap-1.5">{children}</span>
}

// Locked with aria-disabled while saving: a disabled button would drop the keyboard focus.
export function ValueButton({
  label,
  saving,
  children,
  ...props
}: ComponentProps<'button'> & { label: string; saving: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-disabled={saving || undefined}
      // the negative margin keeps the value on the column's left edge
      className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-disabled:cursor-default aria-disabled:hover:bg-transparent aria-expanded:bg-muted"
    >
      <span className="sr-only">{label}: </span>
      {children}
      <span className="ml-auto flex size-3.5 shrink-0 items-center justify-center">
        {saving ? (
          <SavingDot />
        ) : (
          <ChevronDown className="size-3.5 text-muted-foreground opacity-50 group-hover:opacity-100" />
        )}
      </span>
    </button>
  )
}
