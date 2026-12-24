import { QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { boardOfAddress } from './lib/boardPath'
import { followBoard } from './lib/boardRouting'
import { makeRoomForMacWindowButtons, stopOverscrollInDesktopApp } from './lib/desktop'
import { openExternalLinksInSystemBrowser } from './lib/externalLinks'
import { openFudaLinksInDesktopApp } from './lib/fudaLinks'
import { createQueryClient } from './lib/queryClient'
import { zoomWithKeysInDesktopApp } from './lib/zoomShortcuts'
import { routeTree } from './routeTree.gen'
import './index.css'

const queryClient = createQueryClient()

openExternalLinksInSystemBrowser()
zoomWithKeysInDesktopApp()
stopOverscrollInDesktopApp()
makeRoomForMacWindowButtons()

const webViewScheme = !window.location.protocol.startsWith('http')

// The router treats any non-http address, such as the desktop app's wails://, as an external link.
const router = createRouter({
  routeTree,
  basepath: boardOfAddress(window.location.pathname) || '/',
  context: { queryClient },
  origin: webViewScheme ? 'http://localhost' : undefined,
})

followBoard(router)
openFudaLinksInDesktopApp(router, queryClient)

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }

  interface HistoryState {
    fromPanelLink?: true
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
