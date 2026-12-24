// Only the macOS app serves the page from wails://, so this is known before the first render.
export const isMacApp = window.location.protocol === 'wails:'

export function isDesktopApp() {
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

export function makeRoomForMacWindowButtons() {
  if (!isMacApp) {
    return
  }

  const root = document.documentElement
  root.classList.add('mac-app')

  // macOS hides the window buttons in full screen.
  const setFullScreen = (on: boolean) => root.classList.toggle('mac-full-screen', on)
  whenDesktopApp(() => {
    void import('@wailsio/runtime').then(async ({ Events, Window }) => {
      Events.On(Events.Types.Common.WindowFullscreen, () => setFullScreen(true))
      Events.On(Events.Types.Common.WindowUnFullscreen, () => setFullScreen(false))
      setFullScreen(await Window.IsFullscreen())
    })
  })
}

// In a browser the rule could also turn off pull to refresh and swipe back.
export function stopOverscrollInDesktopApp() {
  // WebKit reads the page's rule from `html`, not from `body`.
  whenDesktopApp(() => {
    document.documentElement.style.overscrollBehavior = 'none'
  })
}
