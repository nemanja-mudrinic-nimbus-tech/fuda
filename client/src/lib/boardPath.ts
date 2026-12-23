const segmentCounts: Record<string, number> = { github: 2, azure: 3, local: 1 }

export function boardPrefix(pathname: string): string {
  const [host, ...rest] = pathname.split('/').filter(Boolean)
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

export const BOARD_PREFIX =
  typeof window === 'undefined' ? '' : boardPrefix(window.location.pathname)

export function boardHref(href: string): string {
  return href.startsWith(BOARD_PREFIX + '/') || !BOARD_PREFIX ? href : BOARD_PREFIX + href
}

export function openLink(href: string, navigate: (href: string) => void) {
  if (/^https?:/.test(href)) {
    window.open(href, '_blank', 'noreferrer')
  } else {
    navigate(boardHref(href))
  }
}
