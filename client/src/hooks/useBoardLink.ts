import { useRouter } from '@tanstack/react-router'
import type { MouseEvent } from 'react'

// A real link, so a modified click still opens a new tab or window; a plain click stays in the page.
export function useBoardLink() {
  const router = useRouter()

  return (href: string, { open = false } = {}) => ({
    href,
    onClick: (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return
      }

      event.preventDefault()

      if (!open && href !== router.history.location.href) {
        router.history.push(href)
      }
    },
  })
}
