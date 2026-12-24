import { Loader2Icon } from 'lucide-react'
import { SaveStateDot } from '@/components/atoms/SaveStateDot'
import { Button } from '@/components/ui/button'
import type { DocSnapshot } from '@/lib/docSession'

export function SaveControls({
  snapshot,
  keepsDraft,
  onDiscard,
  onSave,
}: {
  snapshot: DocSnapshot
  keepsDraft: boolean
  onDiscard: () => void
  onSave: () => void
}) {
  const saving = snapshot.saveState === 'saving'

  return (
    <>
      <SaveStateDot state={snapshot.saveState} />
      {keepsDraft && !snapshot.conflict && (snapshot.dirty || snapshot.saveState === 'failed') && (
        <>
          <Button variant="outline" size="sm" onClick={onDiscard} disabled={saving}>
            Discard
          </Button>
          <Button size="sm" onClick={onSave} disabled={saving}>
            {saving && <Loader2Icon className="animate-spin" />}
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      )}
    </>
  )
}
