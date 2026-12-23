// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { EpicOverview } from '@/lib/api'
import type * as Queries from '@/lib/queries'
import { boardSearchSchema } from '@/lib/filters'
import { renderWithBoard } from '@/test/render'
import { OverviewButton } from './OverviewButton'

vi.mock('@/lib/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof Queries>()),
  useLinks: () => undefined,
}))

const auth: EpicOverview = {
  epic: 'auth',
  path: 'docs/board/tasks/auth/overview.md',
  body: '# Destination',
  counts: {},
  archived: 0,
}

async function renderButton(overviews: EpicOverview[], search: string) {
  const root = createRootRoute({ component: Outlet })
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: boardSearchSchema,
    component: () => <OverviewButton overviews={overviews} columns={[]} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: [`/${search}`] }),
  })

  renderWithBoard(
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>,
  )

  return screen.findByRole<HTMLButtonElement>('button', { name: 'Epic overview' })
}

async function tooltipOf(button: HTMLElement) {
  fireEvent.focus(button.parentElement as HTMLElement)

  return (await screen.findByRole('tooltip')).textContent
}

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

describe('OverviewButton', () => {
  it('is enabled when the one selected epic has an overview', async () => {
    const button = await renderButton([auth], '?label=epic%3Aauth')

    expect(button.disabled).toBe(false)
    expect(await tooltipOf(button)).toBe('Show the overview of auth')
  })

  it('is disabled when the selected epic has no overview, and says why', async () => {
    const button = await renderButton([], '?label=epic%3Asearch')

    expect(button.disabled).toBe(true)
    expect(await tooltipOf(button)).toBe('The folder of search has no overview.md')
  })

  it.each(['', '?label=epic%3Aauth%2Cepic%3Abilling'])(
    'asks to select one epic for the filter "%s"',
    async (search) => {
      const button = await renderButton([auth], search)

      expect(button.disabled).toBe(true)
      expect(await tooltipOf(button)).toBe('Select one epic in the filter')
    },
  )
})
