import { useSyncExternalStore } from 'react'

// index.html repeats these to set the zoom before the first paint.
export const zoomLevels = [80, 90, 100, 110, 125, 150]

const storageKey = 'fuda-zoom'
const defaultZoom = 100
const listeners = new Set<() => void>()

function readZoom(): number {
  try {
    const stored = localStorage.getItem(storageKey)

    return zoomLevels.find((level) => String(level) === stored) ?? defaultZoom
  } catch {
    return defaultZoom
  }
}

function apply(zoom: number) {
  document.documentElement.style.fontSize = zoom === defaultZoom ? '' : `${zoom}%`
  listeners.forEach((listener) => listener())
}

function setZoom(next: number) {
  try {
    if (next === defaultZoom) {
      localStorage.removeItem(storageKey)
    } else {
      localStorage.setItem(storageKey, String(next))
    }
  } catch {
    return
  }
  apply(next)
}

// Another tab changed the stored zoom; a null key means it cleared all of storage.
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) {
    apply(readZoom())
  }
})

export function zoomIn() {
  const current = readZoom()
  setZoom(zoomLevels.find((level) => level > current) ?? current)
}

export function zoomOut() {
  const current = readZoom()
  setZoom(zoomLevels.findLast((level) => level < current) ?? current)
}

export function resetZoom() {
  setZoom(defaultZoom)
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

export function useZoom() {
  const zoom = useSyncExternalStore(subscribe, readZoom, () => defaultZoom)

  return {
    zoom,
    canZoomIn: zoom < zoomLevels[zoomLevels.length - 1],
    canZoomOut: zoom > zoomLevels[0],
    canReset: zoom !== defaultZoom,
  }
}
