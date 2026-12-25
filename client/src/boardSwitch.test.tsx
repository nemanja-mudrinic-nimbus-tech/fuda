// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { EditorView } from '@codemirror/view'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoardData, Card, TaskDetail } from '@/lib/api'
import { boardOfAddress } from '@/lib/boardPath'
import { followBoard } from '@/lib/boardRouting'
import { indexedDbDrafts } from '@/lib/drafts'
import { createQueryClient } from '@/lib/queryClient'
import { routeTree } from './routeTree.gen'

type Answer = (response: Response) => void

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const names: Record<string, string> = { a: 'Alpha', b: 'Beta' }

let host: 'github' | 'local' = 'github'
let requests: string[] = []
let held: Record<string, Answer> = {}
let slowBoard: string | undefined
let problems: BoardData['problems'] = []
let stop: () => void

const path = (board: string) => `/${host}/${host === 'local' ? board : `o/${board}`}`

function card(board: string): Card {
  return {
    id: 'A-1',
    title: `${names[board]} task`,
    status: 'backlog',
    column: 'backlog',
    owners: [],
    testers: [],
    labels: [],
    prefix: 'A',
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
  }
}

const task = (board: string): TaskDetail => ({
  ...card(board),
  custom: [],
  activities: [],
  markdown: 'Body\n',
})

const column = (id: string) => ({
  id,
  name: id,
  statuses: [id],
  prOpen: false,
  done: false,
  unknown: false,
  activity: false,
})

const boardData = (board: string): BoardData => ({
  title: names[board]!,
  origin: { host, repo: board },
  columns: [column('backlog'), column('done')],
  cards: [card(board)],
  facets: {
    statuses: ['backlog', 'done'],
    people: [{ id: 'milos', name: 'Milos', kind: 'human', aliases: [] }],
    testers: [],
    labelGroups: [],
    labelColors: {},
    prefixes: ['A'],
  },
  overviews: [],
  problems,
  sync: { branch: { branch: 'main', sha: `sha-${board}`, syncedAt: '' }, lastAttempt: '' },
  readOnly: false,
  addsMedia: false,
})

function answer(url: string, init?: RequestInit): Response | Promise<Response> {
  const method = init?.method ?? 'GET'
  requests.push(`${method} ${url}`)

  if (url === '/api/boards') {
    return json({
      boards: ['a', 'b'].map((b) => ({ host, repo: b, path: path(b), title: names[b] })),
      hosts: [],
    })
  }

  if (url === '/api/guide') {
    return json([])
  }

  if (url === '/api/version') {
    return json({ version: '1.0.0', boardFormat: '1' })
  }

  const board = url.includes('/a/') ? 'a' : 'b'

  if (method === 'POST') {
    return new Promise<Response>((resolve) => (held[url] = resolve))
  }

  if (url.endsWith('/board')) {
    if (board === slowBoard) {
      return new Promise<Response>((resolve) => (held[url] = resolve))
    }

    return json(boardData(board))
  }

  if (url.endsWith('/source')) {
    return json({ content: 'Body\n', version: 'v1' })
  }

  if (url.endsWith('/tasks/A-1')) {
    return json(task(board))
  }

  if (url.endsWith('/links')) {
    return json({
      prefix: '',
      docsRoot: '',
      docs: [],
      assets: [],
      videos: {},
      mediaFolder: '',
      tasks: {},
      codeUrl: '',
    })
  }

  return json([])
}

async function openApp(address: string) {
  window.history.replaceState(null, '', address)
  const queryClient = createQueryClient()
  const router = createRouter({
    routeTree,
    basepath: boardOfAddress(window.location.pathname) || '/',
    context: { queryClient },
  })
  stop = followBoard(router)
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return { router, queryClient }
}

const shown = (board: string) =>
  screen.findByText(`${names[board]} task`, undefined, { timeout: 3000 })
const go = (router: Awaited<ReturnType<typeof openApp>>['router'], address: string) =>
  act(async () => router.history.push(address))
const question = () => screen.queryByRole('alertdialog')

function move() {
  const dragged = screen.getByText(/ task$/).closest('[draggable="true"]')!
  const target = screen.getByRole('button', { name: 'Collapse done' }).closest('section')!

  fireEvent.dragStart(dragged, { dataTransfer: { setData: () => {}, setDragImage: () => {} } })
  fireEvent.dragOver(target)
  fireEvent.drop(target)
}

async function typeInTask() {
  const element = await screen.findByTestId('live-markdown-editor', undefined, { timeout: 3000 })
  const editor = await waitFor(() => {
    const created = element.querySelector<HTMLElement>('.cm-editor')
    expect(created).not.toBeNull()

    return created!
  })
  await act(async () =>
    EditorView.findFromDOM(editor)!.dispatch({ changes: { from: 0, insert: 'typed ' } }),
  )
}

const reply = (url: string, response: Response) => act(async () => held[url]!(response))

beforeEach(() => {
  host = 'github'
  requests = []
  held = {}
  slowBoard = undefined
  problems = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init))
  window.scrollTo = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  Element.prototype.scrollIntoView = () => {}
})

afterEach(() => {
  cleanup()
  stop()
  toast.dismiss()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the Archive', () => {
  const archived: TaskDetail = {
    ...task('a'),
    id: 'A-9',
    title: 'Archived task',
    archived: true,
    labels: ['bug'],
    blocks: ['A-1'],
    path: 'docs/board/archive/A-9.md',
    markdown: 'See [the other one](A-1.md)\n',
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.endsWith('/archive')) {
        return json([archived])
      }

      if (url.endsWith('/tasks/A-9')) {
        return json(archived)
      }

      if (url.endsWith('/links')) {
        return json({
          prefix: '/github/o/a',
          docsRoot: 'docs',
          docs: [],
          assets: [],
          tasks: { 'docs/board/archive/A-1.md': 'A-1' },
          codeUrl: '',
        })
      }

      return answer(url, init)
    })
  })

  it('opens a Task in place and keeps the search when it closes', async () => {
    const { router } = await openApp('/github/o/a/archive')
    await userEvent.type(await screen.findByPlaceholderText('Search archived tasks'), 'arch')
    await userEvent.click(await screen.findByRole('link', { name: /A-9/ }))

    expect(await screen.findByRole('heading', { name: 'Archived task' })).toBeTruthy()
    expect(router.history.location.href).toBe('/github/o/a/archive?task=A-9')
    expect(screen.queryByRole('button', { name: 'bug' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(router.history.location.href).toBe('/github/o/a/archive'))
    expect(screen.getByPlaceholderText<HTMLInputElement>('Search archived tasks').value).toBe(
      'arch',
    )
  })

  it.each(['A-1', 'the other one'])('follows the Task link "%s" in place', async (name) => {
    const { router } = await openApp('/github/o/a/archive?task=A-9')

    await userEvent.click(await screen.findByRole('link', { name }))

    expect(await screen.findByRole('heading', { name: 'Alpha task' })).toBeTruthy()
    expect(router.history.location.href).toBe('/github/o/a/archive?task=A-1')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'Archived task' })).toBeTruthy()
  })
})

describe('a Task link outside the Archive', () => {
  const markdown = 'See [the other one](A-2.md)\n'
  let readOnly = false

  beforeEach(() => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.endsWith('/board')) {
        return json({ ...boardData('a'), readOnly })
      }

      if (url.endsWith('/tasks/A-1')) {
        return json({ ...task('a'), markdown })
      }

      if (url.endsWith('/tasks/A-2')) {
        return json({ ...task('a'), id: 'A-2', title: 'Second task' })
      }

      if (url.includes('/source')) {
        return json({ content: markdown, version: 'v1' })
      }

      if (url.includes('/docs?')) {
        return json({ path: 'a.md', title: 'A', markdown: 'Doc\n', backlinks: ['A-2'] })
      }

      if (url.endsWith('/links')) {
        return json({
          prefix: '/github/o/a',
          docsRoot: 'docs',
          docs: [],
          assets: [],
          tasks: { 'docs/board/tasks/A-2.md': 'A-2' },
          codeUrl: '',
        })
      }

      return answer(url, init)
    })
  })

  async function followsInPlace(click: () => Promise<unknown>) {
    const { router } = await openApp('/github/o/a/?view=list&sort=added&q=task&task=A-1')

    await click()

    expect(await screen.findByRole('heading', { name: 'Second task' })).toBeTruthy()
    expect(router.history.location.search).toBe('?view=list&sort=added&q=task&task=A-2')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'Alpha task' })).toBeTruthy()
  }

  it('keeps the filters, sort and view from the read-only view', async () => {
    readOnly = true

    await followsInPlace(async () =>
      userEvent.click(await screen.findByRole('link', { name: 'the other one' })),
    )
  })

  it('keeps the filters, sort and view from the editor', async () => {
    readOnly = false

    await followsInPlace(async () => {
      const editor = await screen.findByTestId('live-markdown-editor', undefined, {
        timeout: 3000,
      })
      const link = await waitFor(() => {
        const found = editor.querySelector('[data-href]')
        expect(found).not.toBeNull()

        return found!
      })
      fireEvent.click(link, { metaKey: true })
    })
  })

  it('opens over the Board from a Doc', async () => {
    readOnly = true
    const { router } = await openApp('/github/o/a/docs/a.md')

    await userEvent.click(await screen.findByRole('link', { name: 'A-2' }))

    expect(await screen.findByRole('heading', { name: 'Second task' })).toBeTruthy()
    expect(router.history.location.href).toBe('/github/o/a/?task=A-2')
  })
})

describe('switching Boards', () => {
  it('changes the page in place and keeps the header', async () => {
    const { router } = await openApp('/github/o/a/?view=list&q=task')
    await shown('a')
    const logo = screen.getByRole('link', { name: /all Boards/ })
    requests = []

    await userEvent.click(screen.getByRole('button', { name: 'Switch Board' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Beta' }))

    await shown('b')
    expect(screen.getByRole('link', { name: /all Boards/ })).toBe(logo)
    expect(router.history.location.href).toBe('/github/o/b/?view=list')
    expect(requests.filter((r) => r.includes('/o/a/'))).toEqual([])
    expect(screen.getByRole('link', { name: 'Insights' }).getAttribute('href')).toBe(
      '/github/o/b/insights',
    )
  })

  it('keeps the filter bar, disabled, while the other Board loads', async () => {
    slowBoard = 'b'
    const { router } = await openApp(`${path('a')}/`)
    await shown('a')
    const controls = () => [
      screen.getByPlaceholderText('Search id, title, people, labels'),
      screen.getByRole('button', { name: /^Filter/ }),
      screen.getByRole('button', { name: 'Epic overview' }),
      screen.getByRole('radio', { name: 'List view' }),
      screen.getByRole('combobox'),
    ]

    await go(router, `${path('b')}/`)

    await screen.findByRole('status', { name: 'Loading the board' })
    expect(controls().filter((c) => !c.matches(':disabled'))).toEqual([])
    fireEvent.keyDown(window, { key: 'f' })
    expect(screen.queryByPlaceholderText('Filter by…')).toBeNull()

    await reply(`/api${path('b')}/board`, json(boardData('b')))

    await shown('b')
    expect(screen.getByRole('button', { name: /^Filter/ }).matches(':disabled')).toBe(false)
  })

  it('shows no active filters until the Board has loaded', async () => {
    slowBoard = 'b'
    await openApp(`${path('b')}/?owner=milos`)

    await screen.findByRole('status', { name: 'Loading the board' })
    expect(screen.queryByRole('button', { name: 'Remove Owner filter' })).toBeNull()

    await reply(`/api${path('b')}/board`, json(boardData('b')))

    expect(await screen.findByRole('button', { name: 'Remove Owner filter' })).toBeTruthy()
  })

  it('does nothing for the Board that is open', async () => {
    const { router } = await openApp('/github/o/a/?q=task')
    await shown('a')

    await userEvent.click(screen.getByRole('button', { name: 'Switch Board' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Alpha' }))

    expect(router.history.location.href).toBe('/github/o/a/?q=task')
  })

  it('follows Back and Forward, and never shows the other Board its Task', async () => {
    const { router } = await openApp('/github/o/a/?task=A-1')
    expect(await screen.findByRole('heading', { name: 'Alpha task' })).toBeTruthy()

    await go(router, '/github/o/b/?task=A-1')
    expect(await screen.findByRole('heading', { name: 'Beta task' })).toBeTruthy()

    await act(async () => router.history.back())
    expect(await screen.findByRole('heading', { name: 'Alpha task' })).toBeTruthy()

    await act(async () => router.history.forward())
    expect(await screen.findByRole('heading', { name: 'Beta task' })).toBeTruthy()
  })

  it('asks before leaving while a Move is saving, and says where it failed', async () => {
    const error = vi.spyOn(toast, 'error')
    const { router } = await openApp('/github/o/a/')
    await shown('a')
    move()

    await go(router, '/github/o/a/archive')
    expect(question()).toBeNull()
    await go(router, '/github/o/a/')

    await go(router, '/github/o/b/')
    const dialog = await screen.findByRole('alertdialog', { name: 'A change is still saving' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }))
    expect(router.history.location.href).toBe('/github/o/a/')

    await go(router, '/github/o/b/')
    await userEvent.click(await screen.findByRole('button', { name: 'Switch anyway' }))
    await shown('b')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)

    await reply('/api/github/o/a/tasks/A-1/move', json({ error: 'changed' }, 409))

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith('A-1 on Alpha: the move was not saved', expect.anything()),
    )
    expect(requests.filter((r) => r.startsWith('POST'))).toEqual([
      'POST /api/github/o/a/tasks/A-1/move',
    ])
  })

  it('logs in to the host of the Board that failed, not of the open one', async () => {
    const error = vi.spyOn(toast, 'error')
    const { router } = await openApp('/github/o/a/')
    await shown('a')
    move()
    await go(router, '/azure/o/p/b/')
    await userEvent.click(await screen.findByRole('button', { name: 'Switch anyway' }))
    await shown('b')

    await reply('/api/github/o/a/tasks/A-1/move', json({ error: 'expired' }, 401))

    await waitFor(() => expect(error).toHaveBeenCalled())
    const assign = vi.fn()
    vi.stubGlobal('location', { pathname: '/azure/o/p/b/', search: '', assign })
    const action = error.mock.calls[0]![1]!.action as unknown as { onClick: () => void }
    action.onClick()
    expect(assign).toHaveBeenCalledWith('/auth/github/login?return=%2Fgithub%2Fo%2Fa%2F')
  })

  it('drops the question when Forward returns to the Board, and the next Back still asks', async () => {
    const { router } = await openApp('/github/o/b/')
    await shown('b')
    await go(router, '/github/o/a/')
    await shown('a')
    move()

    await act(async () => router.history.back())
    await screen.findByRole('alertdialog')
    await act(async () => router.history.forward())
    await waitFor(() => expect(question()).toBeNull())

    await act(async () => router.history.back())
    await userEvent.click(await screen.findByRole('button', { name: 'Stay' }))
    await waitFor(() => expect(window.location.pathname).toBe('/github/o/a/'))

    await act(async () => router.history.back())
    await userEvent.click(await screen.findByRole('button', { name: 'Switch anyway' }))
    await shown('b')
  })

  it('drops the question when another navigation leaves after the save ended', async () => {
    const { router } = await openApp('/github/o/a/')
    await shown('a')
    move()
    await go(router, '/')
    await screen.findByRole('alertdialog', { name: 'A change is still saving' })
    await reply('/api/github/o/a/tasks/A-1/move', new Response(null, { status: 204 }))
    await screen.findByRole('alertdialog', { name: 'The change was saved' })

    await go(router, '/github/o/b/')

    await shown('b')
    expect(question()).toBeNull()
  })

  it('keeps the question open when the save ends under it', async () => {
    const { router } = await openApp('/github/o/a/')
    await shown('a')
    move()
    await go(router, '/')
    await screen.findByRole('alertdialog', { name: 'A change is still saving' })

    await reply('/api/github/o/a/tasks/A-1/move', new Response(null, { status: 204 }))

    expect(await screen.findByRole('alertdialog', { name: 'The change was saved' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Switch anyway' }))
    expect(await screen.findByRole('heading', { name: 'Boards' })).toBeTruthy()
  })

  it('sends owner picks to the Board they were made on, also when the page is left', async () => {
    const { router } = await openApp('/github/o/a/?task=A-1')
    await userEvent.click(await screen.findByRole('button', { name: /Owner/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Milos/ }))

    await go(router, '/github/o/b/')
    await shown('b')

    await waitFor(() =>
      expect(requests.filter((r) => r.startsWith('POST'))).toEqual([
        'POST /api/github/o/a/tasks/A-1/assign',
      ]),
    )
  })

  it('saves the text of a Local Board to that Board when it is left', async () => {
    host = 'local'
    const { router } = await openApp('/local/a/?task=A-1')
    await typeInTask()

    await go(router, '/local/b/')
    await shown('b')

    expect(requests.filter((r) => r.startsWith('POST'))).toEqual([
      'POST /api/local/a/tasks/A-1/save',
    ])
  })

  it('asks about unsaved text on a git Board, and keeps the Draft when left', async () => {
    const { router } = await openApp('/github/o/a/?task=A-1')
    await typeInTask()

    await go(router, '/github/o/b/')
    await userEvent.click(
      within(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).getByRole(
        'button',
        { name: 'Stay' },
      ),
    )
    expect(router.history.location.href).toBe('/github/o/a/?task=A-1')

    await go(router, '/github/o/b/')
    await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))
    await shown('b')

    expect(await indexedDbDrafts(indexedDB).get('/github/o/a', 'task:A-1')).toMatchObject({
      text: 'typed Body\n',
    })
    expect(requests.filter((r) => r.startsWith('POST'))).toEqual([])
  })
})

describe('the header while a Task is open', () => {
  const taskHeading = (name = 'Alpha task') => screen.findByRole('heading', { name })
  const panel = () => screen.queryByRole('dialog', { name: /task$/ })
  const problemsPanel = () => screen.queryByRole('dialog', { name: 'Files fuda could not use' })
  const picker = () => screen.getByRole('button', { name: 'Switch Board' })
  const focused = () => document.activeElement as HTMLElement
  const header = () => document.querySelector<HTMLElement>('[data-slot="app-header"]')!
  const pickBoard = async (name: string) => {
    await userEvent.click(picker())
    await userEvent.click(screen.getByRole('menuitem', { name }))
  }

  // a switch that leaves unsaved text keeps the Draft, which the next test would open on
  beforeEach(() => indexedDbDrafts(indexedDB).remove('/github/o/a', 'task:A-1'))

  it('switches Boards from the picker, and only closing the menu keeps the Task', async () => {
    const { router } = await openApp('/github/o/a/?task=A-1')
    await taskHeading()

    await userEvent.click(picker())
    await userEvent.keyboard('{Escape}')
    await pickBoard('Alpha')
    expect(panel()).not.toBeNull()

    await pickBoard('Beta')

    await shown('b')
    expect(router.history.location.href).toBe('/github/o/b/')
    expect(panel()).toBeNull()
  })

  it('asks before a switch drops unsaved text', async () => {
    const { router } = await openApp('/github/o/a/?task=A-1')
    await typeInTask()

    await pickBoard('Beta')
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }))

    expect(router.history.location.href).toBe('/github/o/a/?task=A-1')
    expect(screen.getByTestId('live-markdown-editor').textContent).toContain('typed')

    await pickBoard('Beta')
    await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))

    await shown('b')
  })

  it('keeps the Task on a press in the header, and closes it on the dimmed page', async () => {
    await openApp('/github/o/a/?task=A-1')
    await taskHeading()
    const page = () => screen.getByText('Alpha task', { selector: 'main *' }).closest('[inert]')

    await userEvent.click(header())

    expect(panel()).not.toBeNull()
    expect(page()).not.toBeNull()

    await userEvent.click(document.querySelector('[data-slot="sheet-overlay"]')!)

    await waitFor(() => expect(panel()).toBeNull())
    expect(page()).toBeNull()
  })

  it('closes the Task on the Board tab and keeps the filters until a second click', async () => {
    const { router } = await openApp('/github/o/a/?view=list&q=task&task=A-1')
    await taskHeading()

    await userEvent.click(screen.getByRole('link', { name: 'Board' }))

    await waitFor(() => expect(panel()).toBeNull())
    expect(router.history.location.href).toBe('/github/o/a/?view=list&q=task')

    await userEvent.click(screen.getByRole('link', { name: 'Board' }))

    await waitFor(() => expect(router.history.location.href).toBe('/github/o/a/'))
  })

  it('opens Problems over the Task and closes only Problems again', async () => {
    problems = [{ path: 'docs/board/tasks/A-2.md', reason: 'no title' }]
    await openApp('/github/o/a/?task=A-1')
    await typeInTask()

    await userEvent.click(screen.getByRole('button', { name: /problem/ }))

    expect(problemsPanel()).not.toBeNull()
    expect(screen.getByRole('dialog', { name: 'Alpha task' }).hasAttribute('inert')).toBe(true)

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(problemsPanel()).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Alpha task' }).hasAttribute('inert')).toBe(false)
    expect(screen.getByTestId('live-markdown-editor').textContent).toContain('typed')
    expect(question()).toBeNull()
  })

  it('does not reopen Problems when a sync clears the last one and a later one finds more', async () => {
    const found = [{ path: 'docs/board/tasks/A-2.md', reason: 'no title' }]
    problems = found
    const { queryClient } = await openApp('/github/o/a/?task=A-1')
    await taskHeading()
    await userEvent.click(screen.getByRole('button', { name: /problem/ }))

    problems = []
    await act(() => queryClient.invalidateQueries())
    await waitFor(() => expect(problemsPanel()).toBeNull())

    problems = found
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByRole('button', { name: /problem/ })).toBeTruthy()
    expect(problemsPanel()).toBeNull()
  })

  it('leaves the focus in the Task that Problems closed for', async () => {
    problems = [{ path: 'docs/board/tasks/A-2.md', reason: 'no title' }]
    await openApp('/github/o/a/')
    await shown('a')
    await userEvent.click(screen.getByRole('button', { name: /problem/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Open command palette' }))
    await userEvent.click(await screen.findByRole('option', { name: /Alpha task/ }))

    await taskHeading()
    await waitFor(() => expect(problemsPanel()).toBeNull())
    // the closing panel hands the focus back one tick after it has gone
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.getByRole('dialog', { name: 'Alpha task' }).contains(focused())).toBe(true)
  })

  it('closes Problems when the Board changes, but not when Stay stops the change', async () => {
    problems = [{ path: 'docs/board/tasks/A-2.md', reason: 'no title' }]
    await openApp('/github/o/a/?task=A-1')
    await typeInTask()
    await userEvent.click(screen.getByRole('button', { name: /problem/ }))

    await pickBoard('Beta')
    await userEvent.click(await screen.findByRole('button', { name: 'Stay' }))
    expect(problemsPanel()).not.toBeNull()

    await pickBoard('Beta')
    await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))

    await shown('b')
    await waitFor(() => expect(problemsPanel()).toBeNull())
  })

  it.each([
    ['the Owner list', /^Owner/],
    ['Settings', 'Settings'],
  ])('lets the first click outside %s close only that', async (_, name) => {
    await openApp('/github/o/a/?task=A-1')
    await taskHeading()

    await userEvent.click(screen.getByRole('button', { name }))
    const overlay = document.querySelector('[data-slot="sheet-overlay"]')!
    // the press falls through the overlay, so it reaches the page's root and not the Close
    expect(getComputedStyle(overlay).pointerEvents).toBe('none')
    await userEvent.click(document.documentElement)

    await waitFor(() => expect(document.querySelector('[data-slot="popover-content"]')).toBeNull())
    expect(panel()).not.toBeNull()
  })

  it('takes Tab from either end of the panel to the header', async () => {
    await openApp('/github/o/a/?task=A-1')
    await taskHeading()
    const close = screen.getByRole('button', { name: 'Close' })

    close.focus()
    await userEvent.tab()
    expect(focused()).toBe(screen.getByRole('link', { name: /all Boards/ }))

    screen.getByRole('button', { name: 'Copy task ID' }).focus()
    await userEvent.tab({ shift: true })
    expect(header().contains(focused())).toBe(true)
    expect(focused()).toBe(screen.getByRole('button', { name: /^Account|^Settings/ }))
  })
})
