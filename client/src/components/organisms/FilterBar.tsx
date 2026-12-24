import { LayoutGrid, List } from 'lucide-react'
import { Hint } from '@/components/atoms/Hint'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ActiveFilters } from '@/components/molecules/ActiveFilters'
import { OverviewButton } from '@/components/molecules/OverviewButton'
import { FilterMenu } from '@/components/molecules/FilterMenu'
import { SearchInput } from '@/components/molecules/SearchInput'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import { useFilterGroups } from '@/hooks/useFilterGroups'
import type { BoardData, Facets } from '@/lib/api'

const noFacets: Facets = {
  statuses: [],
  people: [],
  testers: [],
  labelGroups: [],
  labelColors: {},
  prefixes: [],
}
const none: never[] = []

export function FilterBar({ data, shown }: { data?: BoardData; shown: number }) {
  const { search, update } = useBoardSearch()
  const columns = data?.columns ?? none
  const cards = data?.cards ?? none
  const me = data?.me?.personId
  const groups = useFilterGroups(data?.facets ?? noFacets, columns, cards, me)

  return (
    <fieldset
      disabled={!data}
      className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border/60 bg-card/50 px-3 py-2.5 backdrop-blur-sm sm:px-4 disabled:[&_:disabled:not([data-no-epic])]:animate-dim-late"
    >
      <SearchInput value={search.q} onChange={(q) => update({ q })} />
      <FilterMenu groups={groups} me={me} disabled={!data} />
      {data && <ActiveFilters groups={groups} />}
      <OverviewButton overviews={data?.overviews ?? none} columns={columns} />
      <div className="ml-auto flex items-center gap-3">
        <ToggleGroup
          type="single"
          variant="outline"
          value={search.view ?? 'board'}
          onValueChange={(v) => v && update({ view: v === 'list' ? 'list' : undefined })}
        >
          <Hint label="Board">
            <ToggleGroupItem
              value="board"
              aria-label="Board view"
              className="bg-card px-2 shadow-xs"
            >
              <LayoutGrid className="size-3.5" />
            </ToggleGroupItem>
          </Hint>
          <Hint label="List">
            <ToggleGroupItem value="list" aria-label="List view" className="bg-card px-2 shadow-xs">
              <List className="size-3.5" />
            </ToggleGroupItem>
          </Hint>
        </ToggleGroup>
        <span className="min-w-16 text-center text-xs text-muted-foreground tabular-nums">
          {!data
            ? '– tasks'
            : shown === cards.length
              ? `${shown} tasks`
              : `${shown} of ${cards.length}`}
        </span>
        <Select
          disabled={!data}
          value={search.sort ?? 'id'}
          onValueChange={(v) => update({ sort: v === 'added' ? 'added' : undefined })}
        >
          <SelectTrigger className="w-36 bg-card font-medium shadow-xs [&>svg]:size-3.5">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="id">Sort by id</SelectItem>
            <SelectItem value="added">Newest first</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </fieldset>
  )
}
