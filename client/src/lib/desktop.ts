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

// In a browser the rule could also turn off pull to refresh and swipe back.
export function stopOverscrollInDesktopApp() {
  // WebKit reads the page's rule from `html`, not from `body`.
  whenDesktopApp(() => {
    document.documentElement.style.overscrollBehavior = 'none'
  })
}
