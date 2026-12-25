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
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { indexedDbDrafts } from '@/lib/drafts'
import DocEditor from './DocEditor'

const api = vi.hoisted(() => ({
  path: '',
  docSource: vi.fn(async () => ({ content: 'Body\n', version: 'v1' })),
  saveDoc: vi.fn(async () => ({ version: 'v2' })),
}))

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  boardApi: () => api,
}))

const links = {
  prefix: '',
  docsRoot: '',
  docs: [],
  assets: [],
  videos: {},
  mediaFolder: '',
  tasks: {},
  codeUrl: '',
}

function DocPage() {
  const pageRef = useRef<HTMLElement>(null)

  return (
    <main ref={pageRef} tabIndex={-1}>
      <DocEditor
        path="a.md"
        links={links}
        local={false}
        addsMedia
        fallback="Read only"
        pageRef={pageRef}
      />
    </main>
  )
}

async function renderDoc() {
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={new QueryClient()}>
        <Outlet />
      </QueryClientProvider>
    ),
  })
  const home = createRoute({ getParentRoute: () => root, path: '/', component: () => 'Home' })
  const doc = createRoute({
    getParentRoute: () => root,
    path: '/docs/a.md',
    component: DocPage,
  })
  const router = createRouter({
    routeTree: root.addChildren([home, doc]),
    history: createMemoryHistory({ initialEntries: ['/docs/a.md'] }),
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

const press = (name: string) =>
  act(async () => {
    const button = screen.getByRole('button', { name })
    button.focus()
    fireEvent.click(button)
  })

const escape = (view: EditorView) =>
  act(async () => {
    fireEvent.keyDown(view.contentDOM, { key: 'Escape' })
  })

const question = () => screen.queryByRole('alertdialog')

beforeEach(async () => {
  await indexedDbDrafts(indexedDB).remove('', 'a.md')
})

afterEach(cleanup)

describe('discarding the text of a Doc', () => {
  it('asks on the Discard button, and brings back the Board text', async () => {
    const { view } = await renderDoc()
    await type(view)

    await press('Discard')
    expect(
      screen.getByRole('alertdialog', { name: 'Discard your changes to this doc?' }),
    ).toBeDefined()
    await press('Discard')

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')))
    expect(view.state.doc.toString()).toBe('Body\n')
  })

  it('asks on Escape, and keeps the text on Keep editing', async () => {
    const { view } = await renderDoc()
    await type(view)
    act(() => view.focus())

    await escape(view)
    await press('Keep editing')

    await waitFor(() => expect(document.activeElement).toBe(view.contentDOM))
    expect(question()).toBeNull()
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('does nothing on Escape while a Save is running', async () => {
    vi.mocked(api.saveDoc).mockImplementationOnce(() => new Promise(() => {}))
    const { view } = await renderDoc()
    await type(view)
    await press('Save')

    await escape(view)

    expect(question()).toBeNull()
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })
})

describe('leaving a Doc with unsaved text', () => {
  it('stays on Stay', async () => {
    const { router, view } = await renderDoc()
    await type(view)

    await act(async () => void router.navigate({ to: '/' }))
    expect((await screen.findByRole('alertdialog')).textContent).toContain(
      'Your changes to this doc are not on the Board yet.',
    )
    await press('Stay')

    expect(router.state.location.pathname).toBe('/docs/a.md')
    expect(question()).toBeNull()
    expect(view.state.doc.toString()).toBe('typed Body\n')
  })

  it('asks when the address goes straight to history, as for a fuda link', async () => {
    const { router, view } = await renderDoc()
    await type(view)

    act(() => router.history.push('/'))

    expect(await screen.findByRole('alertdialog')).toBeDefined()
    await press('Stay')
    expect(router.state.location.pathname).toBe('/docs/a.md')
  })

  it('leaves on Leave', async () => {
    const { router, view } = await renderDoc()
    await type(view)

    await act(async () => void router.navigate({ to: '/' }))
    await screen.findByRole('alertdialog')
    await press('Leave')

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('brings unsaved text back after the page was closed', async () => {
    const first = await renderDoc()
    await type(first.view)
    await waitFor(async () =>
      expect(await indexedDbDrafts(indexedDB).get('', 'a.md')).toBeDefined(),
    )
    cleanup()

    const { view } = await renderDoc()

    expect(view.state.doc.toString()).toBe('typed Body\n')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined()
  })
})
