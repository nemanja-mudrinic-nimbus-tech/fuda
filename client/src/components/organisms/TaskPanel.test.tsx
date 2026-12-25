// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskDetail } from '@/lib/api'
import { boardSearchSchema } from '@/lib/filters'
import { TooltipProvider } from '@/components/ui/tooltip'
import { TaskPanel } from './TaskPanel'

vi.mock('@/hooks/useLeaveWarning', () => ({ useLeaveWarning: vi.fn() }))

function task(id: string, markdown: string, extra: Partial<TaskDetail> = {}): TaskDetail {
  return {
    id,
    title: `Title ${id}`,
    status: 'backlog',
    column: 'backlog',
    owners: [],
    testers: [],
    labels: [],
    prefix: '',
    added: '',
    claimed: '',
    prs: [],
    openPrs: [],
    blockedByIds: [],
    blocks: [],
    references: [],
    referencedBy: [],
    archived: false,
    path: `docs/board/tasks/${id}.md`,
    custom: [],
    activities: [],
    markdown,
    ...extra,
  }
}

const tasks: Record<string, TaskDetail> = {
  'A-1': task('A-1', 'see B-2', { blocks: ['C-3'] }),
  'B-2': task('B-2', 'see C-3', { labels: ['bug'] }),
  'C-3': task('C-3', 'the end'),
  'D-4': task('D-4', 'two repositories', {
    prs: [12, 7],
    openPrs: [
      { number: 12, url: 'https://git.test/app/pull/12' },
      { number: 12, url: 'https://git.test/api/pull/12' },
    ],
  }),
}

vi.mock('@/lib/queries', () => ({
  useTask: (id?: string) => ({
    data: id ? tasks[id] : undefined,
    isError: false,
    dataUpdatedAt: 0,
  }),
  useBoard: () => ({
    data: {
      cards: [tasks['A-1'], tasks['B-2'], tasks['C-3']],
      columns: [],
      readOnly: true,
      facets: { people: [] },
    },
    dataUpdatedAt: 0,
  }),
  useLinks: () => ({
    prefix: '',
    docsRoot: '',
    docs: [],
    assets: [],
    videos: {},
    mediaFolder: '',
    tasks: {},
    codeUrl: '',
  }),
  useAssign: () => ({}),
  useMove: () => ({}),
  usePendingMoves: () => [],
  usePendingAssigns: () => [],
}))

async function renderPanel(initial: string) {
  const root = createRootRoute({
    component: () => (
      <TooltipProvider>
        <Outlet />
      </TooltipProvider>
    ),
  })
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: boardSearchSchema,
    component: () => <TaskPanel />,
  })
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: [initial] }),
  })

  render(<RouterProvider router={router} />)

  if (initial.includes('task=')) {
    await screen.findByText(/^Title /)
  }

  return router
}

const back = () => screen.queryByRole('button', { name: 'Back' })
const titleIs = (id: string) => screen.findByText(`Title ${id}`)

afterEach(cleanup)

describe('TaskPanel copy task ID', () => {
  const writeText = vi.fn(() => Promise.resolve())

  beforeEach(() => {
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('copies just the ID on a read-only board and shows Copied for 1.5s', async () => {
    await renderPanel('/?task=A-1')
    vi.useFakeTimers()
    const button = screen.getByRole('button', { name: 'Copy task ID' })
    expect(button.textContent).toBe('')

    await act(async () => {
      fireEvent.click(button)
    })
    expect(writeText).toHaveBeenCalledWith('A-1')
    expect(button.textContent).toBe('Copied')

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(button.textContent).toBe('')
  })
})

describe('TaskPanel back button', () => {
  it('is hidden when the panel was opened by a deep link', async () => {
    await renderPanel('/?task=A-1')
    expect(back()).toBeNull()
  })

  it('is hidden when the panel was opened from the board, also after closing and reopening', async () => {
    const router = await renderPanel('/')
    await act(() => router.navigate({ to: '/', search: { task: 'A-1' } }))
    await titleIs('A-1')
    expect(back()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByText('Title A-1')).toBeNull())
    await act(() => router.navigate({ to: '/', search: { task: 'B-2' } }))
    await titleIs('B-2')
    expect(back()).toBeNull()
  })

  it('appears after following a link in the task text and keeps filter, sort and view', async () => {
    const router = await renderPanel('/?task=A-1&sort=added&view=list&owner=milos')
    fireEvent.click(screen.getByRole('link', { name: 'B-2' }))
    await titleIs('B-2')
    expect(back()).not.toBeNull()
    expect(router.state.location.search).toMatchObject({
      task: 'B-2',
      sort: 'added',
      view: 'list',
      owner: 'milos',
    })

    fireEvent.click(back()!)
    await titleIs('A-1')
    expect(router.state.location.search).toMatchObject({
      task: 'A-1',
      sort: 'added',
      view: 'list',
      owner: 'milos',
    })
    expect(back()).toBeNull()
  })

  it('appears after following a link in Blocks', async () => {
    await renderPanel('/?task=A-1')
    const blocks = screen.getAllByRole('link', { name: 'C-3' })
    fireEvent.click(blocks[0]!)
    await titleIs('C-3')
    expect(back()).not.toBeNull()
  })

  it('steps back one task at a time and disappears at the start of the trail', async () => {
    await renderPanel('/?task=A-1')
    fireEvent.click(screen.getByRole('link', { name: 'B-2' }))
    await titleIs('B-2')
    fireEvent.click(screen.getByRole('link', { name: 'C-3' }))
    await titleIs('C-3')

    fireEvent.click(back()!)
    await titleIs('B-2')
    expect(back()).not.toBeNull()

    fireEvent.click(back()!)
    await titleIs('A-1')
    expect(back()).toBeNull()
  })

  it('returns to the task with its scroll position', async () => {
    await renderPanel('/?task=A-1')
    const panel = document.querySelector('[data-slot="sheet-content"]')!
    let top = 0
    Object.defineProperty(panel, 'scrollTop', {
      get: () => top,
      set: (value: number) => {
        top = value
      },
      configurable: true,
    })

    top = 120
    fireEvent.click(screen.getByRole('link', { name: 'B-2' }))
    await titleIs('B-2')
    expect(top).toBe(0)

    top = 40
    fireEvent.click(back()!)
    await titleIs('A-1')
    expect(top).toBe(120)
  })

  it('stays after a label filter is toggled inside the panel', async () => {
    const router = await renderPanel('/?task=A-1')
    fireEvent.click(screen.getByRole('link', { name: 'B-2' }))
    await titleIs('B-2')

    fireEvent.click(screen.getByText('bug'))
    await waitFor(() => expect(router.state.location.search).toMatchObject({ label: 'bug' }))
    expect(back()).not.toBeNull()

    fireEvent.click(back()!)
    await titleIs('A-1')
  })
})

describe('TaskPanel pull requests', () => {
  it('lists open PRs of two repositories that share a number', async () => {
    await renderPanel('/?task=D-4')

    const links = screen.getAllByRole('link', { name: /^#/ })

    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['#12open', 'https://git.test/app/pull/12'],
      ['#12open', 'https://git.test/api/pull/12'],
    ])
    expect(screen.getByText('#7').closest('a')).toBeNull()
  })
})
