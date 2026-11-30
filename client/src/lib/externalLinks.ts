export function externalUrl(href: string, pageOrigin: string): string | null {
  const url = URL.parse(href)

  if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin === pageOrigin) {
    return null
  }

  return url.href
}

export function openExternalLinksInSystemBrowser() {
  document.addEventListener('click', (e) => {
    const anchor = (e.target as Element).closest('a')
    const url = anchor && externalUrl(anchor.href, window.location.origin)

    if (!url) {
      return
    }

    e.preventDefault()
    void import('@wailsio/runtime').then(({ Browser }) => Browser.OpenURL(url))
  })
}
