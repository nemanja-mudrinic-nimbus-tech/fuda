import type { Column, EpicOverview } from './api'
import { listOf } from './filters'

export function selectedEpic(labelParam: string | undefined): string | undefined {
  const epics = listOf(labelParam)
    .filter((l) => l.startsWith('epic:'))
    .map((l) => l.slice('epic:'.length))

  return epics.length === 1 ? epics[0] : undefined
}

export function progressRows(
  overview: EpicOverview,
  columns: Column[],
): { name: string; count: number }[] {
  return [
    ...columns.map((c) => ({ name: c.name, count: overview.counts[c.id] ?? 0 })),
    { name: 'Archived', count: overview.archived },
  ]
}
