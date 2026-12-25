import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router'
import { Fragment, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/components/molecules/ConfirmDialog'
import { InstallBanner } from '@/components/molecules/InstallBanner'
import { AppHeader } from '@/components/organisms/AppHeader'
import { useSheetOpen } from '@/components/ui/sheet'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTheme } from '@/hooks/useTheme'
import { useSavingQuestion } from '@/hooks/useSavingQuestion'
import { useZoom } from '@/hooks/useZoom'
import { ApiError } from '@/lib/api'
import { BoardPathContext, boardOfAddress, useBoardPath } from '@/lib/boardPath'
import { installUrl } from '@/lib/hosts'
import { useBoard, useBoardListing } from '@/lib/queries'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // part of the matches, so the Board and the page change in the same render
  beforeLoad: ({ location }) => ({ boardPath: boardOfAddress(location.publicHref) }),
  component: RootLayout,
})

function RootLayout() {
  const boardPath = Route.useRouteContext({ select: (context) => context.boardPath })

  return (
    <BoardPathContext value={boardPath}>
      <Shell />
    </BoardPathContext>
  )
}

function Shell() {
  const boardPath = useBoardPath()
  const savingQuestion = useSavingQuestion()
  const { data, error } = useBoard()
  const install = installUrl(useBoardListing().data)
  const { resolved } = useTheme()
  const { zoom } = useZoom()
  const client = useQueryClient()
  const head = data?.sync.branch.sha
  const sheetOpen = useSheetOpen()

  useEffect(() => {
    if (!head) {
      return
    }

    for (const key of ['task', 'search', 'archive', 'doc']) {
      void client.invalidateQueries({ queryKey: [boardPath, key] })
    }
  }, [boardPath, head, client])

  useEffect(() => {
    document.title = data?.title ? `${data.title} · fuda` : 'fuda'
  }, [data?.title])

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-svh flex-col text-foreground">
        <AppHeader board={data} />
        <div className="contents" inert={sheetOpen}>
          <InstallBanner />
          {/* keyed, so nothing of one Board's page carries over to the next */}
          <Fragment key={boardPath}>
            {error instanceof ApiError && error.code === 'no-main-branch' ? (
              <p className="p-6 text-sm text-muted-foreground">
                This repository has no <code>main</code> branch. fuda reads and writes{' '}
                <code>main</code>. Create it, for example by pushing a first commit, then reload.
              </p>
            ) : error instanceof ApiError && error.status === 404 ? (
              <p className="p-6 text-sm text-muted-foreground">
                No Board at this address, or you cannot see it. The repository name must start with{' '}
                <code>fuda-</code>, on GitHub the fuda GitHub App must be installed on it, and your
                account must have access to it.
                {install && (
                  <>
                    {' '}
                    <a href={install} className="underline underline-offset-2">
                      Install the fuda GitHub App
                    </a>
                    .
                  </>
                )}
              </p>
            ) : error instanceof ApiError && error.status === 403 ? (
              <p className="p-6 text-sm text-muted-foreground">
                The host says you have no access to this Board. Ask the repository owner to give you
                access.
              </p>
            ) : (
              <Outlet />
            )}
          </Fragment>
        </div>
      </div>
      <ConfirmDialog {...savingQuestion} fallbackFocus={() => null} />
      {/* Sonner measures a toast once; the key makes it measure open ones again after a zoom. */}
      <Toaster
        key={zoom}
        theme={resolved}
        position="bottom-right"
        richColors
        closeButton
        gap={(14 * zoom) / 100}
        offset="1.5rem"
        mobileOffset="1rem"
      />
    </TooltipProvider>
  )
}
