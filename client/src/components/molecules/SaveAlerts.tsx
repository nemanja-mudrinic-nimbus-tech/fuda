import { Button } from '@/components/ui/button'
import type { DocSnapshot, EditedNoun } from '@/lib/docSession'

export function SaveAlerts({
  snapshot,
  noun,
  onCopy,
  onUseLatest,
}: {
  snapshot: DocSnapshot
  noun: EditedNoun
  onCopy: () => void
  onUseLatest: () => void
}) {
  if (snapshot.conflict) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 text-sm text-destructive"
      >
        <p className="min-w-0 flex-1">
          {snapshot.failure} Your changes did not merge with it, so this{' '}
          {noun === 'doc' ? 'page' : 'panel'} now shows the latest version. Copy your changes before
          you use it.
        </p>
        <Button variant="outline" size="sm" onClick={onCopy}>
          Copy my changes
        </Button>
        <Button variant="outline" size="sm" onClick={onUseLatest}>
          Use the latest version
        </Button>
      </div>
    )
  }

  if (snapshot.saveState !== 'failed' || !snapshot.failure) {
    return null
  }

  return (
    <p role="alert" className="px-4 pt-3 text-sm text-destructive">
      {snapshot.failure}
    </p>
  )
}
