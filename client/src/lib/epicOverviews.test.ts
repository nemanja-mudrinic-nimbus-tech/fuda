import { describe, expect, it } from 'vitest'
import type { Column, EpicOverview } from './api'
import { progressRows, selectedEpic } from './epicOverviews'

const overview: EpicOverview = {
  epic: 'auth',
  path: 'docs/board/tasks/auth/overview.md',
  body: '# Destination',
  counts: { backlog: 2, merged: 1 },
  archived: 3,
}

describe('selectedEpic', () => {
  it('returns the single selected epic', () => {
    expect(selectedEpic('epic:auth')).toBe('auth')
    expect(selectedEpic('type:bug,epic:billing')).toBe('billing')
  })

  it('is undefined unless exactly one epic is selected', () => {
    expect(selectedEpic(undefined)).toBeUndefined()
    expect(selectedEpic('type:bug')).toBeUndefined()
    expect(selectedEpic('epic:auth,epic:billing')).toBeUndefined()
  })
})

describe('progressRows', () => {
  const columns = [
    { id: 'backlog', name: 'Backlog' },
    { id: 'in-review', name: 'In review' },
    { id: 'merged', name: 'Merged' },
  ] as Column[]

  it('lists every board column in board order, then Archived', () => {
    expect(progressRows(overview, columns)).toEqual([
      { name: 'Backlog', count: 2 },
      { name: 'In review', count: 0 },
      { name: 'Merged', count: 1 },
      { name: 'Archived', count: 3 },
    ])
  })
})
