function isDesktopApp() {
  const wails: unknown = '_wails' in window ? window._wails : undefined

  return typeof wails === 'object' && wails !== null && 'environment' in wails
}

export function whenDesktopApp(start: () => void) {
  // The desktop app injects its environment after the page loads; the web app never does.
  if (isDesktopApp()) {
    start()
  } else {
    window.addEventListener('wails:runtime-config-ready', start, { once: true })
  }
}
