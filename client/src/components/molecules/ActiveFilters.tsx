import { format, parseISO } from 'date-fns'
import { ActiveFilter, ActiveFilterShell } from '@/components/molecules/ActiveFilter'
import { Button } from '@/components/ui/button'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import type { FilterGroup } from '@/hooks/useFilterGroups'
import { namesOnly, splitOwners } from '@/lib/filters'

function day(value?: string): string {
  return value ? format(parseISO(value), 'd MMM') : '…'
}

function ActiveFlag({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <ActiveFilterShell onRemove={onRemove} removeLabel={`Remove ${label}`}>
      <span className="flex items-center px-2 font-medium">{label}</span>
    </ActiveFilterShell>
  )
}

export function ActiveFilters({ groups }: { groups: FilterGroup[] }) {
  const { search, update, clear } = useBoardSearch()
  const owners = splitOwners(search.owner)
  const { noOwner } = owners
  const active = groups
    .map((g) =>
      g.id === 'owner' && noOwner
        ? { ...namesOnly(g), clear: () => update({ owner: owners.withoutNames }) }
        : g,
    )
    .filter((g) => g.selected.length > 0)
  const dated = Boolean(search.from || search.to)

  if (
    active.length === 0 &&
    !noOwner &&
    !dated &&
    !search.blocked &&
    !search.available &&
    !search.q
  ) {
    return null
  }

  return (
    <>
      {active.map((g) => (
        <ActiveFilter key={g.id} group={g} />
      ))}
      {noOwner && (
        <ActiveFlag label="No owner" onRemove={() => update({ owner: owners.withoutNoOwner })} />
      )}
      {dated && (
        <ActiveFlag
          label={`Added ${day(search.from)} – ${day(search.to)}`}
          onRemove={() => update({ from: undefined, to: undefined })}
        />
      )}
      {search.blocked && (
        <ActiveFlag label="Blocked" onRemove={() => update({ blocked: undefined })} />
      )}
      {search.available && (
        <ActiveFlag label="Available" onRemove={() => update({ available: undefined })} />
      )}
      <Button variant="ghost" className="text-muted-foreground" onClick={clear}>
        Clear
      </Button>
    </>
  )
}
