// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoardListing } from '@/lib/api'
import type { BoardListData } from '@/lib/hosts'
import { createQueryClient } from '@/lib/queryClient'
import { keys } from '@/lib/queries'
import { azure, github } from '@/test/hosts'
import { BoardList } from './BoardList'

const installUrl = 'https://github.com/apps/my-fuda/installations/new'
const app: BoardListing = { host: 'github', repo: 'acme/app', path: '/github/acme/app', title: 'a' }
const tool: BoardListing = { ...app, repo: 'acme/tool', path: '/github/acme/tool', title: 't' }
const granted: BoardListing = { ...app, repo: 'acme/new', path: '/github/acme/new', title: 'n' }

function listing(boards: BoardListing[], loggedIn = true): BoardListData {
  return { boards, hosts: [{ ...github(loggedIn), installUrl }] }
}

async function renderList(data: BoardListData) {
  const client = createQueryClient()
  client.setQueryData(keys.boards, data)
  const router = createRouter({
    routeTree: createRootRoute({ component: BoardList }),
    history: createMemoryHistory(),
  })
  await router.load()

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByRole('main')

  return client
}

const accessLink = () => screen.queryByRole('link', { name: 'Configure on GitHub' })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('BoardList', () => {
  it.each([
    ['with Boards', [app, tool]],
    ['with none', []],
  ])('links to the access settings %s', async (_, boards) => {
    await renderList(listing(boards))
    expect(accessLink()?.getAttribute('href')).toBe(installUrl)
    expect(accessLink()?.getAttribute('target')).toBe('_blank')
    expect(screen.getAllByRole('link')).toHaveLength(boards.length + 1)
  })

  it('says there are no Boards when another host is logged out', async () => {
    await renderList({ boards: [], hosts: [github(), azure(false)] })
    expect(screen.getByText(/No Boards yet/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Log in to Azure DevOps' })).toBeTruthy()
  })

  it('does not say there are no Boards when a host could not be read', async () => {
    await renderList({ boards: [], hosts: [{ ...github(), error: 'boom' }] })
    expect(screen.getByText('Could not list Boards on GitHub.')).toBeTruthy()
    expect(screen.queryByText(/No Boards yet/)).toBeNull()
  })

  it('has no access settings link when logged out of GitHub', async () => {
    await renderList(listing([], false))
    expect(accessLink()).toBeNull()
  })

  it('reads again on a return to the window and lists a granted repository', async () => {
    vi.stubGlobal('fetch', async () => Response.json(listing([app, tool, granted])))
    await renderList(listing([app, tool]))
    act(() => void window.dispatchEvent(new Event('focus')))
    expect(await screen.findByRole('link', { name: 'acme/new' })).toBeTruthy()
  })

  it('keeps the listed Boards when the read fails', async () => {
    // a refusal is not retried, so the query fails at once
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 403 }))
    const client = await renderList(listing([app, tool]))
    act(() => void window.dispatchEvent(new Event('focus')))
    await act(() =>
      vi.waitFor(() => expect(client.getQueryState(keys.boards)?.status).toBe('error')),
    )
    expect(screen.getByRole('link', { name: 'acme/app' })).toBeTruthy()
    expect(screen.queryByText(/Could not list Boards/)).toBeNull()
  })
})
