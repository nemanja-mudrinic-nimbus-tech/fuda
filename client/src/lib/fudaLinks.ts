import type { QueryClient } from '@tanstack/react-query'
import type { AnyRouter } from '@tanstack/react-router'
import { boardOfAddress } from './boardPath'
import { isDesktopApp, whenDesktopApp } from './desktop'
import type { BoardListData } from './hosts'
import { keys } from './queries'

type Target = { task: string } | { doc: string }

function address(board: string, target: Target): string {
  const desktop = isDesktopApp()
  const path =
    'task' in target
      ? `${desktop ? '/task/' : '/?task='}${encodeURIComponent(target.task)}`
      : `/docs/${target.doc.split('/').map(encodeURIComponent).join('/')}`

  return (desktop ? 'fuda:/' : window.location.origin) + board + path
}

// Built on the click: the desktop app may announce itself after the first render.
export function fudaLink(board: string, target: Target): (() => string) | undefined {
  // A Local Board's id is a folder name on one machine, so there is nothing to share.
  if (!board || board.startsWith('/local/')) {
    return undefined
  }

  return () => address(board, target)
}

export function fudaLinkOpener(router: AnyRouter, client: QueryClient) {
  return (event: Event) => {
    const address = (event as CustomEvent<string>).detail
    const board = boardOfAddress(address)
    const listing = client.getQueryData<BoardListData>(keys.boards)
    event.preventDefault()

    // a folder that was just opened is not in the list yet
    if (!listing?.boards.some((entry) => entry.path === board)) {
      void client.invalidateQueries({ queryKey: keys.boards })
    }

    const task = new URL(address, 'http://localhost').searchParams.get('task')
    const sameBoard = board === boardOfAddress(router.history.location.href)

    if (task && sameBoard && router.state.matches.at(-1)?.routeId === '/') {
      void router.navigate({ to: '/', search: (prev: object) => ({ ...prev, task }) })
    } else if (address !== router.history.location.href) {
      // navigate() would read a path segment that starts with "$" as a route parameter.
      router.history.push(address)
    }
  }
}

export function openFudaLinksInDesktopApp(router: AnyRouter, client: QueryClient) {
  whenDesktopApp(() => window.addEventListener('fuda:open', fudaLinkOpener(router, client)))
}
