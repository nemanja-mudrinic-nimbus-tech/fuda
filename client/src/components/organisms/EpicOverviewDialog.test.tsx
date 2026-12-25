// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Column, EpicOverview } from '@/lib/api'
import { boardSearchSchema } from '@/lib/filters'
import { EpicOverviewDialog } from './EpicOverviewDialog'
// The dialog loads this lazily; loading it here keeps a slow import out of findByTestId's 1 s limit.
import './LiveMarkdownEditor'

vi.mock('@/lib/queries', () => ({
  useLinks: () => ({
    prefix: '',
    docsRoot: 'docs',
    docs: [],
    assets: [],
    tasks: { 'docs/board/tasks/auth/A-1-task.md': 'A-1' },
    videos: {},
    mediaFolder: '',
    codeUrl: '',
  }),
}))

const overview: EpicOverview = {
  epic: 'auth',
  path: 'docs/board/tasks/auth/overview.md',
  body: '# Destination\n\n- Sign in works\n- Sign out works\n\nSee [the first task](A-1-task.md).\n',
  counts: { backlog: 2 },
  archived: 0,
}

async function renderDialog(onOpenChange = vi.fn()) {
  const root = createRootRoute({ component: Outlet })
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: boardSearchSchema,
    component: () => (
      <EpicOverviewDialog
        overview={overview}
        columns={[{ id: 'backlog', name: 'Backlog' }] as Column[]}
        open
        onOpenChange={onOpenChange}
      />
    ),
  })
  const docs = createRoute({ getParentRoute: () => root, path: '/docs/$' })
  const router = createRouter({
    routeTree: root.addChildren([index, docs]),
    history: createMemoryHistory({ initialEntries: ['/?label=epic%3Aauth'] }),
  })

  render(
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>,
  )

  const editor = await screen.findByTestId('live-markdown-editor')
  await waitFor(() => expect(editor.querySelector('.cm-lp-h1')).not.toBeNull())

  return { editor, router, onOpenChange }
}

afterEach(cleanup)

describe('EpicOverviewDialog', () => {
  it('shows the overview body as read-only rendered markdown and links to the doc', async () => {
    const { editor } = await renderDialog()

    expect(editor.querySelector('.cm-lp-h1')?.textContent).toContain('Destination')
    expect(editor.querySelectorAll('.cm-lp-bullet')).toHaveLength(2)
    expect(editor.textContent).not.toContain('- Sign in')
    expect(editor.querySelector('.cm-content')?.getAttribute('contenteditable')).toBe('false')
    expect(screen.getByRole('link', { name: 'Open in Docs' }).getAttribute('href')).toBe(
      '/docs/board/tasks/auth/overview.md',
    )
  })

  it('follows a task link with a plain click, keeping the board filters', async () => {
    const { editor, router, onOpenChange } = await renderDialog()

    fireEvent.click(editor.querySelector('.cm-lp-link') as Element)

    await waitFor(() => expect(router.state.location.search).toMatchObject({ task: 'A-1' }))
    expect(router.state.location.search).toMatchObject({ label: 'epic:auth' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
