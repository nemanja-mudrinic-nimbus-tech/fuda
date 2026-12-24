import { toast } from 'sonner'
import { whenDesktopApp } from '@/lib/desktop'

type OpenUrl = (url: string) => Promise<void>

export function externalUrl(href: string, pageOrigin: string): string | null {
  let url: URL

  try {
    url = new URL(href)
  } catch {
    return null
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.origin === pageOrigin) {
    return null
  }

  return url.href
}

export function systemBrowserLinks(open: OpenUrl) {
  return (e: MouseEvent) => {
    if (e.button > 1 || !(e.target instanceof Element)) {
      return
    }

    const anchor = e.target.closest('a')
    const url = anchor && externalUrl(anchor.href, window.location.origin)

    if (!url) {
      return
    }

    e.preventDefault()
    open(url).catch(couldNotOpen)
  }
}

function couldNotOpen(error: unknown) {
  toast.error('Could not open the link', {
    description: error instanceof Error ? error.message : String(error),
  })
}

export function openExternalLinksInSystemBrowser() {
  whenDesktopApp(() => {
    import('@wailsio/runtime').then(({ Browser }) => {
      const handle = systemBrowserLinks(Browser.OpenURL)
      // Capture phase: some links stop propagation of their clicks, such as the pull request pills on Task cards.
      window.addEventListener('click', handle, true)
      window.addEventListener('auxclick', handle, true)
    }, couldNotOpen)
  })
}
