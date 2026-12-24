// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

async function linksOn(pathname: string) {
  window.history.replaceState(null, '', pathname)
  vi.resetModules()

  return import('./fudaLinks')
}

const inDesktopApp = () => vi.stubGlobal('_wails', { environment: {} })

afterEach(() => vi.unstubAllGlobals())

describe('building a link', () => {
  it('copies the address on this server in the web app, without filters', async () => {
    const { fudaLink } = await linksOn('/github/o/r/?owner=milos&view=list')

    expect(fudaLink({ task: 'FU-47' })?.()).toBe(`${window.location.origin}/github/o/r/?task=FU-47`)
    expect(fudaLink({ doc: 'adr/a b?.md' })?.()).toBe(
      `${window.location.origin}/github/o/r/docs/adr/a%20b%3F.md`,
    )
  })

  it('copies a fuda link in the desktop app, with the Azure project encoded once', async () => {
    inDesktopApp()
    const { fudaLink } = await linksOn('/azure/org/My%20Project/repo/docs/x.md')

    expect(fudaLink({ task: 'FU-47' })?.()).toBe('fuda://azure/org/My%20Project/repo/task/FU-47')
    expect(fudaLink({ doc: 'epics/my spec.md' })?.()).toBe(
      'fuda://azure/org/My%20Project/repo/docs/epics/my%20spec.md',
    )
  })

  it('has none on a Local Board', async () => {
    const { fudaLink } = await linksOn('/local/app/')

    expect(fudaLink({ task: 'FU-47' })).toBeUndefined()
    expect(fudaLink({ doc: 'a.md' })).toBeUndefined()
  })
})

describe('opening a link', () => {
  async function opened(at: string, address: string) {
    const { fudaLinkOpener } = await linksOn('/github/o/r/')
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

    fudaLinkOpener(router)(event)

    if (event.defaultPrevented) {
      await vi.waitFor(() => expect(router.history.location.href).not.toBe(before))
    }

    return { handled: event.defaultPrevented, location: router.history.location.href }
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
    })
    expect(await opened('/?owner=milos', '/github/o/r/docs/adr/1.md')).toEqual({
      handled: true,
      location: '/github/o/r/docs/adr/1.md',
    })
  })

  it('keeps a Doc path segment that starts with "$"', async () => {
    const { location } = await opened('/', '/github/o/r/docs/$x/b.md')

    expect(location).toBe('/github/o/r/docs/$x/b.md')
  })

  it('leaves another Board to the desktop app', async () => {
    expect(await opened('/', '/github/o/other/?task=B-2')).toEqual({
      handled: false,
      location: '/github/o/r/',
    })
  })
})
