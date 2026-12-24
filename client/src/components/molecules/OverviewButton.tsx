import { ScrollText } from 'lucide-react'
import { useState } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { EpicOverviewDialog } from '@/components/organisms/EpicOverviewDialog'
import { Button } from '@/components/ui/button'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import type { Column, EpicOverview } from '@/lib/api'
import { selectedEpic } from '@/lib/epicOverviews'

export function OverviewButton({
  overviews,
  columns,
}: {
  overviews: EpicOverview[]
  columns: Column[]
}) {
  const { search } = useBoardSearch()
  const [open, setOpen] = useState(false)

  const epic = selectedEpic(search.label)
  const selected = overviews.find((o) => o.epic === epic)

  const hint = () => {
    if (!epic) {
      return 'Select one epic in the filter'
    }

    return selected ? `Show the overview of ${epic}` : `The folder of ${epic} has no overview.md`
  }

  return (
    <>
      <Hint label={hint()}>
        <span>
          <Button
            variant="outline"
            className="bg-card shadow-xs"
            disabled={!selected}
            data-no-epic={!epic || undefined}
            onClick={() => setOpen(true)}
            aria-label="Epic overview"
          >
            <ScrollText className="size-3.5" />
            Overview
          </Button>
        </span>
      </Hint>
      {selected && (
        <EpicOverviewDialog
          overview={selected}
          columns={columns}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </>
  )
}
