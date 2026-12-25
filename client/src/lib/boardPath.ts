import { createContext, useContext } from 'react'

const segmentCounts: Record<string, number> = { github: 2, azure: 3, local: 1 }

export function boardOfAddress(address: string): string {
  const [host, ...rest] = address.split(/[?#]/)[0]!.split('/').filter(Boolean)
  const count = segmentCounts[host ?? '']

  if (!count || rest.length < count) {
    return ''
  }

  return '/' + [host, ...rest.slice(0, count)].join('/')
}

export function loginPath(returnTo: string, login?: string): string {
  const base = login ?? `/auth/${returnTo.startsWith('/azure/') ? 'azure' : 'github'}/login`

  return `${base}?return=${encodeURIComponent(returnTo)}`
}

export function openBoard(): string {
  return boardOfAddress(window.location.pathname)
}

// The Board of the page that is being rendered. It changes in the same render as the page, so a
// component never asks the next Board for its data.
export const BoardPathContext = createContext('')

export function useBoardPath(): string {
  return useContext(BoardPathContext)
}

const periodKeys = ['range', 'from', 'to']
const viewKeys = ['view', 'sort']

// What a switch keeps of the current address: the tab, and the settings that mean the same on every Board.
export function switchAddress(address: string, board: string): string {
  const url = new URL(address, 'http://localhost')
  const page = url.pathname.slice(boardOfAddress(url.pathname).length)
  const under = (tab: string) => page === tab || page.startsWith(`${tab}/`)
  const kept = (keys: string[]) => {
    const params = new URLSearchParams([...url.searchParams].filter(([key]) => keys.includes(key)))

    return params.size > 0 ? `?${params}` : ''
  }

  if (under('/guide')) {
    return board + page
  }

  if (under('/docs')) {
    return `${board}/docs`
  }

  if (under('/archive')) {
    return `${board}/archive`
  }

  if (under('/insights')) {
    return `${board}/insights${kept(periodKeys)}`
  }

  return `${board}/${kept(viewKeys)}`
}

export function boardHref(board: string, href: string): string {
  return href.startsWith(board + '/') || !board ? href : board + href
}

export function taskOf(href: string): string | undefined {
  if (/^https?:/.test(href)) {
    return undefined
  }

  return new URL(href, window.location.origin).searchParams.get('task') ?? undefined
}

export function openLink(board: string, href: string, navigate: (href: string) => void) {
  if (/^(https?:|blob:|\/api\/)/.test(href)) {
    window.open(href, '_blank', 'noreferrer')
  } else {
    navigate(boardHref(board, href))
  }
}
