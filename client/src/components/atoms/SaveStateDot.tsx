import type { SaveState } from '@/lib/docSession'
import { cn } from '@/lib/utils'

const labels: Record<SaveState, string> = {
  clean: '',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  failed: 'Save failed',
}

const looks: Record<SaveState, string> = {
  clean: 'border-emerald-500 bg-emerald-500 opacity-0',
  unsaved: 'border-muted-foreground bg-transparent',
  saving: 'border-amber-500 bg-amber-400',
  saved: 'border-emerald-500 bg-emerald-500',
  failed: 'border-destructive bg-destructive',
}

export function SaveStateDot({ state }: { state: SaveState }) {
  const label = labels[state]

  return (
    <span
      role="img"
      aria-label={label || undefined}
      aria-hidden={label === '' ? true : undefined}
      title={label || undefined}
      data-state={state}
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full border-2 transition-opacity duration-700',
        looks[state],
      )}
    />
  )
}
