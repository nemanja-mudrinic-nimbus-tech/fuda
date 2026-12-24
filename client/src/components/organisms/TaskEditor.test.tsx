// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { EditorView } from '@codemirror/view'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TaskDetail } from '@/lib/api'
import { indexedDbDrafts } from '@/lib/drafts'
import { boardSearchSchema } from '@/lib/filters'
import { TaskPanel } from './TaskPanel'

const task: TaskDetail = {
  id: 'A-1',
  title: 'Title A-1',
  status: 'backlog',
  column: 'backlog',
  owners: [],
  testers: [],
  labels: ['bug'],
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
  path: 'docs/board/tasks/A-1.md',
  custom: [],
  activities: [],
  markdown: 'Body\n',
}

const otherTask: TaskDetail = { ...task, id: 'B-2', title: 'Title B-2' }
const assign = vi.fn(() => Promise.resolve())

let host = 'github'

vi.mock('@/lib/queries', () => ({
  useTask: (id?: string) => ({
    data: id === otherTask.id ? otherTask : id ? task : undefined,
    isError: false,
    dataUpdatedAt: 0,
  }),
  useBoard: () => ({
    data: {
      cards: [],
      columns: [],
      readOnly: false,
      origin: { host },
      facets: { people: [{ id: 'milos', name: 'Milos', kind: 'human', aliases: [] }] },
    },
    dataUpdatedAt: 0,
  }),
  useLinks: () => ({ prefix: '', docsRoot: '', docs: [], assets: [], tasks: {}, codeUrl: '' }),
  useAssign: () => ({ mutateAsync: assign }),
  useMove: () => ({}),
  usePendingMoves: () => [],
  usePendingAssigns: () => [],
}))

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  api: {
    taskSource: vi.fn(async () => ({ content: 'Body\n', version: 'v1' })),
    saveTask: vi.fn(async () => ({ version: 'v2' })),
  },
}))

async function renderPanel() {
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <Outlet />
        </TooltipProvider>
      </QueryClientProvider>
    ),
  })
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: boardSearchSchema,
    component: () => <TaskPanel taskIds={['A-1']} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/?task=A-1'] }),
  })

  render(<RouterProvider router={router} />)
  const element = await screen.findByTestId('live-markdown-editor')
  const editor = await waitFor(() => {
    const created = element.querySelector<HTMLElement>('.cm-editor')
    expect(created).not.toBeNull()

    return created!
  })
  const view = EditorView.findFromDOM(editor)!

  return { router, view }
}

const type = (view: EditorView) =>
  act(async () => view.dispatch({ changes: { from: 0, insert: 'typed ' } }))

const escape = () =>
  act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  })

const confirm = vi.fn(() => false)

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = () => {}
  host = 'github'
  confirm.mockClear()
  window.confirm = confirm
  await indexedDbDrafts(indexedDB).remove('', 'task:A-1')
})

afterEach(cleanup)

describe('leaving a Task with unsaved text', () => {
  it('asks before the panel closes, and stays when the answer is no', async () => {
    const { router, view } = await renderPanel()
    await type(view)

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('saves the Owner picks to the Task they were made on when another one is shown', async () => {
    const { router } = await renderPanel()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Owner:\s*No owner$/ }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('option', { name: /Milos/ }))
    })

    await act(() => router.navigate({ to: '/', search: { task: 'B-2' } }))

    expect(assign).toHaveBeenCalledExactlyOnceWith({
      card: { id: 'A-1', owners: [] },
      owners: ['milos'],
    })
  })

  it('does not ask when a filter is changed from the panel', async () => {
    const { router, view } = await renderPanel()
    await type(view)

    fireEvent.click(screen.getByText('bug'))

    await waitFor(() => expect(router.state.location.search).toMatchObject({ label: 'bug' }))
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('Escape in the Task panel', () => {
  it('asks to discard unsaved text and leaves the panel open', async () => {
    const { router, view } = await renderPanel()
    await type(view)

    await escape()

    expect(confirm).toHaveBeenCalledWith('Discard your changes to this task?')
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
  })

  it('closes only the open Owner list, and keeps the unsaved text', async () => {
    const { router, view } = await renderPanel()
    await type(view)
    await act(async () => {
      // jsdom drops the space between the label and the value
      fireEvent.click(screen.getByRole('button', { name: /^Owner:\s*No owner$/ }))
    })

    await escape()

    await waitFor(() => expect(screen.queryByPlaceholderText('Find a person…')).toBeNull())
    expect(confirm).not.toHaveBeenCalled()
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('closes the panel when nothing is unsaved', async () => {
    const { router } = await renderPanel()

    await escape()

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('closes a Local Board panel without asking', async () => {
    host = 'local'
    const { router, view } = await renderPanel()
    await type(view)

    await escape()

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })
})
