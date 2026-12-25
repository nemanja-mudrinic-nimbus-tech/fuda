// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { EditorView } from '@codemirror/view'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

const boardApi = vi.hoisted(() => ({
  path: '',
  taskSource: vi.fn(async () => ({ content: 'Body\n', version: 'v1' })),
  saveTask: vi.fn(async () => ({ version: 'v2' })),
}))

vi.mock('@/lib/queries', () => ({
  useBoardApi: () => boardApi,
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
  useAssign: () => ({ mutateAsync: assign }),
  useMove: () => ({}),
  usePendingMoves: () => [],
  usePendingAssigns: () => [],
}))

async function renderPanel(
  history: RouterHistory = createMemoryHistory({ initialEntries: ['/?task=A-1'] }),
) {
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
  const router = createRouter({ routeTree: root.addChildren([index]), history })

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

const press = (name: string) =>
  act(async () => {
    const button = screen.getByRole('button', { name })
    button.focus()
    fireEvent.click(button)
  })

const question = () => screen.queryByRole('alertdialog')
const asked = () => screen.findByRole('alertdialog', { name: 'Leave without saving?' })
const button = (name: string) => screen.getByRole('button', { name })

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
  await indexedDbDrafts(indexedDB).remove('', 'task:A-1')
})

afterEach(cleanup)

describe('leaving a Task with unsaved text', () => {
  it('asks before the panel closes, and stays on Stay with the focus where it was', async () => {
    const { router, view } = await renderPanel()
    await type(view)

    await press('Close')

    expect((await asked()).textContent).toContain(
      'Your changes to this task are not on the Board yet. They are kept as a draft in this browser.',
    )
    expect(document.activeElement).toBe(button('Stay'))

    await press('Stay')

    await waitFor(() => expect(document.activeElement).toBe(button('Close')))
    expect(question()).toBeNull()
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('leaves on Leave', async () => {
    const { router, view } = await renderPanel()
    await type(view)

    await press('Close')
    await asked()
    await press('Leave')

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(question()).toBeNull()
  })

  it('stays when the question is clicked away', async () => {
    const { router, view } = await renderPanel()
    await type(view)
    await press('Close')
    await asked()

    await userEvent.click(document.querySelector('[data-slot="dialog-overlay"]')!)

    await waitFor(() => expect(question()).toBeNull())
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
  })

  it('leaves when a Save succeeds while the question is open', async () => {
    let finish!: (saved: { version: string }) => void
    vi.mocked(boardApi.saveTask).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    )
    const { router, view } = await renderPanel()
    await type(view)
    await press('Save')
    await press('Close')
    await asked()

    await act(async () => finish({ version: 'v2' }))

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(question()).toBeNull()
  })

  it('keeps the question open when a Save fails under it', async () => {
    let fail!: (error: Error) => void
    vi.mocked(boardApi.saveTask).mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    )
    const { router, view } = await renderPanel()
    await type(view)
    await press('Save')
    await press('Close')
    await asked()

    await act(async () => fail(new Error('offline')))

    expect(question()).not.toBeNull()
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
  })

  it('brings unsaved text back after the page was closed', async () => {
    const first = await renderPanel()
    await type(first.view)
    await waitFor(async () =>
      expect(await indexedDbDrafts(indexedDB).get('', 'task:A-1')).toBeDefined(),
    )
    cleanup()

    const { view } = await renderPanel()

    expect(view.state.doc.toString()).toBe('typed Body\n')
    expect(button('Save')).toBeDefined()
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
    expect(question()).toBeNull()
  })
})

describe("the browser's Back button with unsaved text", () => {
  let history: RouterHistory

  afterEach(() => history.destroy())

  async function renderAfterTwoEntries() {
    // the index is how the router tells Back from Forward
    const entry = (index: number) => ({ __TSR_index: index, __TSR_key: `${index}` })
    window.history.replaceState(entry(0), '', '/')
    window.history.pushState(entry(1), '', '/?task=B-2')
    window.history.pushState(entry(2), '', '/?task=A-1')
    history = createBrowserHistory()
    const panel = await renderPanel(history)
    await type(panel.view)

    return panel
  }

  const back = () => act(async () => window.history.back())
  const shownAddress = () => waitFor(() => expect(window.location.search).toBe('?task=A-1'))

  it('restores the address on Stay and asks again, and leaves on Leave', async () => {
    const { view } = await renderAfterTwoEntries()

    await back()
    await asked()
    await press('Stay')

    await shownAddress()
    expect(view.state.doc.toString()).toBe('typed Body\n')

    await back()
    await asked()
    await press('Leave')

    await waitFor(() => expect(screen.queryByText('Title A-1')).toBeNull())
    expect(window.location.search).toBe('?task=B-2')
  })

  it('restores the address after Back was pressed twice', async () => {
    await renderAfterTwoEntries()

    await back()
    await asked()
    await back()
    await waitFor(() => expect(window.location.search).toBe(''))
    await press('Stay')

    await shownAddress()
    expect(screen.getByText('Title A-1')).toBeDefined()
  })

  it('closes the question on Forward to the Task still shown', async () => {
    const { view } = await renderAfterTwoEntries()

    await back()
    await asked()
    await act(async () => window.history.forward())

    await waitFor(() => expect(question()).toBeNull())
    await shownAddress()
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })
})

describe('discarding the text of a Task', () => {
  it('asks on the Discard button, and brings back the Board text', async () => {
    const { view } = await renderPanel()
    await type(view)

    await press('Discard')

    const dialog = screen.getByRole('alertdialog', { name: 'Discard your changes to this task?' })
    expect(dialog.textContent).toContain(
      'The text goes back to the version on the Board. You cannot undo this.',
    )
    expect(document.activeElement).toBe(button('Keep editing'))

    await press('Discard')

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')))
    expect(view.state.doc.toString()).toBe('Body\n')
  })

  it('keeps the text on Keep editing, with the focus where it was', async () => {
    const { view } = await renderPanel()
    await type(view)

    await press('Discard')
    await press('Keep editing')

    await waitFor(() => expect(document.activeElement).toBe(button('Discard')))
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })
})

describe('Escape in the Task panel', () => {
  it('asks to discard unsaved text, and a second Escape closes only the question', async () => {
    const { router, view } = await renderPanel()
    await type(view)
    act(() => view.focus())

    await escape()
    expect(screen.getByRole('alertdialog', { name: /Discard your changes/ })).toBeDefined()
    await escape()

    await waitFor(() => expect(document.activeElement).toBe(view.contentDOM))
    expect(question()).toBeNull()
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
    expect(view.state.doc.toString()).toBe('typed Body\n')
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
    expect(question()).toBeNull()
    expect(router.state.location.search).toMatchObject({ task: 'A-1' })
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('closes the panel when nothing is unsaved', async () => {
    const { router } = await renderPanel()

    await escape()

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(question()).toBeNull()
  })

  it('closes a Local Board panel without asking', async () => {
    host = 'local'
    const { router, view } = await renderPanel()
    await type(view)

    await escape()

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('task'))
    expect(question()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })
})
