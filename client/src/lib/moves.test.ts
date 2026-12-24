import { describe, expect, it } from 'vitest'
import type { BoardData, Card, Column } from './api'
import {
  applyPendingMoves,
  canDrag,
  canDrop,
  cardStatus,
  columnStatus,
  stageChoices,
} from './moves'

const column = (id: string, extra: Partial<Column> = {}): Column => ({
  id,
  name: id,
  statuses: [id.replace('-', ' ')],
  prOpen: false,
  done: false,
  unknown: false,
  activity: false,
  ...extra,
})

const card = (id: string, extra: Partial<Card> = {}): Card =>
  ({ id, status: 'backlog', column: 'backlog', openPrs: [], ...extra }) as Card

const board = {
  columns: [
    column('backlog'),
    column('in-progress'),
    column('in-review', { prOpen: true }),
    column('pr-only', { prOpen: true, statuses: [] }),
    column('done', { done: true, statuses: [], days: 14 }),
  ],
  cards: [card('A-1'), card('A-2')],
} as BoardData

describe('applyPendingMoves', () => {
  it('shows a saving card in its new column and status', () => {
    const shown = applyPendingMoves(board, [{ cardId: 'A-1', column: 'in-progress' }])
    expect(shown.cards[0]).toMatchObject({ column: 'in-progress', status: 'in progress' })
    expect(shown.cards[1]).toBe(board.cards[1])
  })
  it('returns the board itself when nothing is saving', () => {
    expect(applyPendingMoves(board, [])).toBe(board)
  })
  it('ignores a move to a column that is gone', () => {
    expect(applyPendingMoves(board, [{ cardId: 'A-1', column: 'nowhere' }]).cards[0]).toBe(
      board.cards[0],
    )
  })
})

describe('cardStatus', () => {
  it('shows In review for an in progress task with an open PR', () => {
    const inReview = card('A-3', { status: 'in progress', column: 'in-review' })
    expect(cardStatus(inReview, board.columns)).toBe('in review')
  })
  it('keeps the file status outside a pr-open Stage', () => {
    const doing = card('A-4', { status: 'in progress', column: 'in-progress' })
    expect(cardStatus(doing, board.columns)).toBe('in progress')
  })
})

describe('canDrag', () => {
  it('refuses a card that is saving', () => {
    expect(canDrag(card('A-1'), true, false)).toBe(false)
  })
  it('refuses a card locked by an open PR', () => {
    expect(canDrag(card('A-1', { openPrs: [{ number: 7, url: 'u' }] }), false, false)).toBe(false)
  })
  it('refuses every card on a read-only board', () => {
    expect(canDrag(card('A-1'), false, true)).toBe(false)
  })
  it('refuses an archived card in the Done column', () => {
    expect(canDrag(card('A-1', { archived: true, column: 'done' }), false, false)).toBe(false)
  })
  it('allows a free card', () => {
    expect(canDrag(card('A-1'), false, false)).toBe(true)
  })
})

describe('canDrop', () => {
  it('refuses its own column and a column only open PRs fill', () => {
    expect(canDrop(card('A-1'), board.columns[0]!)).toBe(false)
    expect(canDrop(card('A-1'), board.columns[3]!)).toBe(false)
  })
  it('refuses the Done column', () => {
    expect(canDrop(card('A-1'), board.columns[4]!)).toBe(false)
  })
  it('accepts another column, In review included when it has a status', () => {
    expect(canDrop(card('A-1'), board.columns[1]!)).toBe(true)
    expect(canDrop(card('A-1'), board.columns[2]!)).toBe(true)
  })
})

describe('stageChoices', () => {
  it('lists the columns a free card can move to, and its own', () => {
    expect(stageChoices(card('A-1'), board.columns, false, false).map((c) => c.id)).toEqual([
      'backlog',
      'in-progress',
      'in-review',
    ])
  })
  it('lists nothing for a card that cannot be dragged', () => {
    expect(stageChoices(card('A-1'), board.columns, true, false)).toEqual([])
    expect(stageChoices(card('A-1'), board.columns, false, true)).toEqual([])
  })
  it('lists nothing when there is nowhere else to go', () => {
    expect(stageChoices(card('A-1'), board.columns.slice(0, 1), false, false)).toEqual([])
  })
})

describe('columnStatus', () => {
  it('names the status a column shows', () => {
    expect(board.columns.map(columnStatus)).toEqual([
      'backlog',
      'in progress',
      'in review',
      'in review',
      'done',
    ])
  })
})
