// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fudaLink, fudaLinkOpener } from './fudaLinks'
import { keys } from './queries'

const inDesktopApp = () => vi.stubGlobal('_wails', { environment: {} })

afterEach(() => vi.unstubAllGlobals())

describe('building a link', () => {
  it('copies the address on this server in the web app, without filters', async () => {
    expect(fudaLink('/github/o/r', { task: 'FU-47' })?.()).toBe(
      `${window.location.origin}/github/o/r/?task=FU-47`,
    )
    expect(fudaLink('/github/o/r', { doc: 'adr/a b?.md' })?.()).toBe(
      `${window.location.origin}/github/o/r/docs/adr/a%20b%3F.md`,
    )
  })

  it('copies a fuda link in the desktop app, with the Azure project encoded once', async () => {
    inDesktopApp()
    const board = '/azure/org/My%20Project/repo'

    expect(fudaLink(board, { task: 'FU-47' })?.()).toBe(
      'fuda://azure/org/My%20Project/repo/task/FU-47',
    )
    expect(fudaLink(board, { doc: 'epics/my spec.md' })?.()).toBe(
      'fuda://azure/org/My%20Project/repo/docs/epics/my%20spec.md',
    )
  })

  it('has none on a Local Board', async () => {
    expect(fudaLink('/local/app', { task: 'FU-47' })).toBeUndefined()
    expect(fudaLink('/local/app', { doc: 'a.md' })).toBeUndefined()
  })
})

describe('opening a link', () => {
  async function opened(at: string, address: string) {
    const client = new QueryClient()
    client.setQueryData(keys.boards, { boards: [{ path: '/github/o/r' }], hosts: [] })
    const reload = vi.spyOn(client, 'invalidateQueries')
    const root = createRootRoute()
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: '/',
          validateSearch: (search: Record<string, unknown>) => search,
        }),
        createRoute({ getParentRoute: () => root, path: '/docs/$' }),
      ]),
      basepath: '/github/o/r',
      history: createMemoryHistory({ initialEntries: [`/github/o/r${at}`] }),
    })
    await router.load()
    const event = new CustomEvent('fuda:open', { detail: address, cancelable: true })

    const before = router.history.location.href

    fudaLinkOpener(router, client)(event)

    if (event.defaultPrevented) {
      await vi.waitFor(() => expect(router.history.location.href).not.toBe(before))
    }

    return {
      handled: event.defaultPrevented,
      location: router.history.location.href,
      reloadsList: reload.mock.calls.length > 0,
    }
  }

  it('keeps the filters and the view for a Task of the open Board', async () => {
    const { handled, location } = await opened(
      '/?view=list&owner=milos&task=A-1',
      '/github/o/r/?task=B-2',
    )
    const url = new URL(location, 'http://localhost')

    expect(handled).toBe(true)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: 'list',
      owner: 'milos',
      task: 'B-2',
    })
  })

  it('goes to the address of a Task from a Doc, and of a Doc from the Board', async () => {
    expect(await opened('/docs/a.md', '/github/o/r/?task=B-2')).toEqual({
      handled: true,
      location: '/github/o/r/?task=B-2',
      reloadsList: false,
    })
    expect(await opened('/?owner=milos', '/github/o/r/docs/adr/1.md')).toEqual({
      handled: true,
      location: '/github/o/r/docs/adr/1.md',
      reloadsList: false,
    })
  })

  it('keeps a Doc path segment that starts with "$"', async () => {
    const { location } = await opened('/', '/github/o/r/docs/$x/b.md')

    expect(location).toBe('/github/o/r/docs/$x/b.md')
  })

  it('opens another Board in the page, and reads the list again for an unknown one', async () => {
    expect(await opened('/?owner=milos', '/github/o/other/?task=B-2')).toEqual({
      handled: true,
      location: '/github/o/other/?task=B-2',
      reloadsList: true,
    })
  })
})
