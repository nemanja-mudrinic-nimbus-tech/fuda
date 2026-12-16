// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EpicMap } from '@/lib/api'
import { EpicMapDialog } from './EpicMapDialog'

vi.mock('@/lib/queries', () => ({
  useLinks: () => ({
    prefix: '',
    docsRoot: 'docs',
    docs: [],
    assets: [],
    tasks: {},
    codeUrl: '',
  }),
}))

const map: EpicMap = {
  epic: 'auth',
  path: 'docs/board/tasks/auth/map.md',
  body: '# Destination\n\n- Sign in works\n- Sign out works\n',
  counts: { backlog: 2 },
  archived: 0,
}

async function renderDialog() {
  const root = createRootRoute({
    component: () => (
      <EpicMapDialog
        map={map}
        columns={[{ id: 'backlog', name: 'Backlog' } as never]}
        open
        onOpenChange={() => {}}
      />
    ),
  })
  const docs = createRoute({ getParentRoute: () => root, path: '/docs/$' })
  const router = createRouter({
    routeTree: root.addChildren([docs]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)
}

afterEach(cleanup)

describe('EpicMapDialog', () => {
  it('shows the map body as rendered markdown and links to the doc', async () => {
    await renderDialog()

    const editor = await screen.findByTestId('live-markdown-editor')
    await waitFor(() => expect(editor.querySelector('.cm-lp-h1')).not.toBeNull())

    expect(editor.querySelector('.cm-lp-h1')?.textContent).toContain('Destination')
    expect(editor.querySelectorAll('.cm-lp-bullet')).toHaveLength(2)
    expect(editor.textContent).not.toContain('- Sign in')

    expect(screen.getByRole('link', { name: 'Open in docs' }).getAttribute('href')).toBe(
      '/docs/board/tasks/auth/map.md',
    )
  })
})
