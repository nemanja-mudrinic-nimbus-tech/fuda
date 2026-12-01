// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Card, Column as ColumnData } from '@/lib/api'
import { Column } from './Column'

vi.mock('@/components/molecules/TaskCard', () => ({
  TaskCard: ({ card }: { card: Card }) => <div data-testid="card">{card.id}</div>,
}))

type Observer = { callback: IntersectionObserverCallback; disconnect: () => void }

let observers: Observer[] = []

beforeEach(() => {
  observers = []
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        observers.push({ callback, disconnect: () => {} })
      }
      observe() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const column = {
  id: 'todo',
  name: 'Todo',
  statuses: ['todo'],
  prOpen: false,
  done: false,
  unknown: false,
  activity: false,
} as ColumnData
const makeCards = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `T-${i}`, column: 'todo' }) as Card)

function renderColumn(cards: Card[]) {
  return render(
    <TooltipProvider>
      <Column
        column={column}
        cards={cards}
        saving={new Set()}
        dropAllowed={false}
        isDraggable={() => false}
        onDragStart={() => {}}
        onDragEnd={() => {}}
        onDrop={() => {}}
        collapsed={false}
        onToggleCollapse={() => {}}
      />
    </TooltipProvider>,
  )
}

function reachEnd() {
  const latest = observers[observers.length - 1]
  act(() => {
    latest.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    )
  })
}

describe('Column', () => {
  it('shows only the first page and the total in the header', () => {
    renderColumn(makeCards(60))
    expect(screen.getAllByTestId('card')).toHaveLength(25)
    expect(screen.getByText('60')).toBeTruthy()
  })

  it('loads the next page when the end of the column is reached', () => {
    renderColumn(makeCards(60))
    reachEnd()
    expect(screen.getAllByTestId('card')).toHaveLength(50)
    reachEnd()
    expect(screen.getAllByTestId('card')).toHaveLength(60)
  })

  it('observes nothing when every card is already shown', () => {
    renderColumn(makeCards(10))
    expect(observers).toHaveLength(0)
  })
})
