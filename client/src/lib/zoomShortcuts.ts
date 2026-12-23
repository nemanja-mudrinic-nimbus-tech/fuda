import { resetZoom, zoomIn, zoomOut } from '@/hooks/useZoom'
import { whenDesktopApp } from '@/lib/desktop'

const actions = new Map([
  ['+', zoomIn],
  ['=', zoomIn],
  ['-', zoomOut],
  ['0', resetZoom],
])

function onKey(e: KeyboardEvent) {
  const action = (e.metaKey || e.ctrlKey) && !e.altKey ? actions.get(e.key) : undefined

  if (action) {
    e.preventDefault()
    action()
  }
}

// In a browser these keys stay the browser's own zoom.
export function zoomWithKeysInDesktopApp() {
  whenDesktopApp(() => window.addEventListener('keydown', onKey))
}
