import { Bot, User, UserRound } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { Avatar } from '@/components/atoms/PersonChip'
import { StatusIcon } from '@/components/atoms/StatusIcon'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import type { Card, Column, Facets } from '@/lib/api'
import { countFacets, listOf, NO_OWNER } from '@/lib/filters'
import { kindValue, ownerMatches, personOf } from '@/lib/people'

export type FilterValue = { value: string; label: ReactNode; text: string; count: number }

export type FilterGroup = {
  id: string
  title: string
  plural: string
  values: FilterValue[]
  selected: string[]
  toggle: (value: string) => void
  clear: () => void
}

const groupTitles: Record<string, [string, string]> = {
  type: ['Type', 'types'],
  epic: ['Epic', 'epics'],
  area: ['Area', 'areas'],
  flag: ['Flag', 'flags'],
  label: ['Label', 'labels'],
}

function titleOf(group: string): [string, string] {
  return groupTitles[group] ?? [group.charAt(0).toUpperCase() + group.slice(1), group]
}

function person(id: string, name: string): ReactNode {
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar id={id} className="size-4.5 text-[0.5rem]" />
      {name}
    </span>
  )
}

function noOwner(count: number): FilterValue {
  return {
    value: NO_OWNER,
    text: 'No owner',
    count,
    label: (
      <span className="inline-flex items-center gap-2">
        <UserRound className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground/60 p-0.5 text-muted-foreground" />
        No owner
      </span>
    ),
  }
}

export function useFilterGroups(
  facets: Facets,
  columns: Column[],
  cards: Card[],
  me?: string,
): FilterGroup[] {
  const { search, toggle, update } = useBoardSearch()
  const counts = useMemo(() => countFacets(cards), [cards])
  const labels = listOf(search.label)

  const labelGroups: FilterGroup[] = facets.labelGroups.map((g) => {
    const prefix = `${g.name}:`
    const [title, plural] = titleOf(g.name)

    return {
      id: `label:${g.name}`,
      title,
      plural,
      values: g.values.map((v) => ({
        value: prefix + v,
        text: v,
        count: counts.label.get(prefix + v) ?? 0,
        label: (
          <span className="inline-flex items-center gap-2">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: facets.labelColors[prefix + v] }}
            />
            {v}
          </span>
        ),
      })),
      selected: labels.filter((l) => l.startsWith(prefix)),
      toggle: (v) => toggle('label', v),
      clear: () =>
        update({ label: labels.filter((l) => !l.startsWith(prefix)).join(',') || undefined }),
    }
  })

  const kinds = facets.people.some((p) => p.kind === 'agent')
    ? (['human', 'agent'] as const).map((kind) => {
        const value = kindValue(kind)
        const title = kind === 'agent' ? 'Agents' : 'Humans'

        return {
          value,
          text: title,
          label: (
            <span className="inline-flex items-center gap-2">
              {kind === 'agent' ? <Bot className="size-3.5" /> : <User className="size-3.5" />}
              {title}
            </span>
          ),
          count: cards.filter((c) => ownerMatches(facets.people, value, c.owners)).length,
        }
      })
    : []

  const people = (
    key: 'owner' | 'tester',
    title: string,
    plural: string,
    ids: string[],
    extra: FilterValue[] = [],
  ): FilterGroup => ({
    id: key,
    title,
    plural,
    values: [
      ...extra,
      ...[...ids]
        .sort((a, b) => Number(b === me) - Number(a === me))
        .map((id) => {
          const p = personOf(facets.people, id)
          const name = id === me ? `${p.name} (you)` : p.name

          return {
            value: id,
            text: [name, ...p.aliases].join(' '),
            label: person(id, name),
            count: counts[key].get(id) ?? 0,
          }
        }),
    ],
    selected: listOf(search[key]),
    toggle: (v) => toggle(key, v),
    clear: () => update({ [key]: undefined }),
  })

  const statusNeeded = columns.some((c) => c.statuses.length > 1 || c.unknown)

  const groups: FilterGroup[] = [
    ...labelGroups.filter((g) => g.id === 'label:type' || g.id === 'label:epic'),
    people(
      'owner',
      'Owner',
      'owners',
      facets.people.map((p) => p.id),
      [noOwner(counts.owner.get(NO_OWNER) ?? 0), ...kinds],
    ),
    ...labelGroups.filter((g) => g.id !== 'label:type' && g.id !== 'label:epic'),
    people('tester', 'Tester', 'testers', facets.testers),
    {
      id: 'status',
      title: 'Status',
      plural: 'statuses',
      values: (statusNeeded ? facets.statuses : []).map((s) => ({
        value: s,
        text: s,
        count: counts.status.get(s) ?? 0,
        label: (
          <span className="inline-flex items-center gap-2">
            <StatusIcon status={s} className="size-3" />
            {s}
          </span>
        ),
      })),
      selected: listOf(search.status),
      toggle: (v) => toggle('status', v),
      clear: () => update({ status: undefined }),
    },
    {
      id: 'prefix',
      title: 'Id prefix',
      plural: 'prefixes',
      values: (facets.prefixes.length > 1 ? facets.prefixes : []).map((p) => ({
        value: p,
        text: p,
        count: counts.prefix.get(p) ?? 0,
        label: <span className="font-mono">{p}</span>,
      })),
      selected: listOf(search.prefix),
      toggle: (v) => toggle('prefix', v),
      clear: () => update({ prefix: undefined }),
    },
  ]

  return groups.filter((g) => g.values.length > 0)
}
