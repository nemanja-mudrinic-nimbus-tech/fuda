import { Hint } from '@/components/atoms/Hint'

export function SavingDot() {
  return (
    <Hint label="Saving to git">
      <span
        role="status"
        aria-label="Saving"
        className="size-1.5 shrink-0 animate-saving rounded-full bg-amber-500"
      />
    </Hint>
  )
}
