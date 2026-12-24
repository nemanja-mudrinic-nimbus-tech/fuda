import type { AnyRouter } from '@tanstack/react-router'
import { BOARD_PREFIX } from './boardPath'
import { isDesktopApp, whenDesktopApp } from './desktop'

type Target = { task: string } | { doc: string }

function address(target: Target): string {
  const desktop = isDesktopApp()
  const path =
    'task' in target
      ? `${desktop ? '/task/' : '/?task='}${encodeURIComponent(target.task)}`
      : `/docs/${target.doc.split('/').map(encodeURIComponent).join('/')}`

  return (desktop ? 'fuda:/' : window.location.origin) + BOARD_PREFIX + path
}

// Built on the click: the desktop app may announce itself after the first render.
export function fudaLink(target: Target): (() => string) | undefined {
  // A Local Board's id is a folder name on one machine, so there is nothing to share.
  if (!BOARD_PREFIX || BOARD_PREFIX.startsWith('/local/')) {
    return undefined
  }

  return () => address(target)
}

export function fudaLinkOpener(router: AnyRouter) {
  return (event: Event) => {
    const address = (event as CustomEvent<string>).detail

    // Another Board needs a page load, which the desktop app does when nothing cancels the event.
    if (!BOARD_PREFIX || !address.startsWith(BOARD_PREFIX + '/')) {
      return
    }

    event.preventDefault()
    const task = new URL(address, 'http://localhost').searchParams.get('task')

    if (task && router.state.matches.at(-1)?.routeId === '/') {
      void router.navigate({ to: '/', search: (prev: object) => ({ ...prev, task }) })
    } else if (address !== router.history.location.href) {
      // navigate() would read a path segment that starts with "$" as a route parameter.
      router.history.push(address)
    }
  }
}

export function openFudaLinksInDesktopApp(router: AnyRouter) {
  whenDesktopApp(() => window.addEventListener('fuda:open', fudaLinkOpener(router)))
}
