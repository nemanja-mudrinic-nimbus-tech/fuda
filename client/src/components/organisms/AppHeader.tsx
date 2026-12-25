import { Link, useRouterState } from '@tanstack/react-router'
import { Archive, BookOpen, ChartColumn, FileText, LayoutGrid, type LucideIcon } from 'lucide-react'
import type { PointerEvent, ReactNode } from 'react'
import { Logo } from '@/components/atoms/Logo'
import { AccountMenu } from '@/components/molecules/AccountMenu'
import { SyncIndicator } from '@/components/molecules/SyncIndicator'
import { SettingsMenu } from '@/components/molecules/SettingsMenu'
import { WorkspacePicker } from '@/components/molecules/WorkspacePicker'
import { CommandPalette } from '@/components/organisms/CommandPalette'
import { ProblemsDrawer } from '@/components/organisms/ProblemsDrawer'
import { useBoardLink } from '@/hooks/useBoardLink'
import { useOpenTaskId } from '@/hooks/useTaskLinks'
import type { BoardData } from '@/lib/api'
import { isMacApp } from '@/lib/desktop'
import { useVersion } from '@/lib/queries'
import { cn } from '@/lib/utils'

const tabClass = cn(
  'relative flex h-full items-center gap-1.5 px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2 header-sm:px-2.5',
  'data-[status=active]:text-foreground data-[status=active]:after:absolute data-[status=active]:after:inset-x-2',
  'data-[status=active]:after:-bottom-px data-[status=active]:after:h-0.5 data-[status=active]:after:rounded-full data-[status=active]:after:bg-primary',
)

function TabLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <Icon className="size-4 header-sm:hidden" aria-hidden="true" />
      <span className="sr-only header-sm:not-sr-only">{children}</span>
    </>
  )
}

function HomeLink() {
  const version = useVersion().data?.version
  const boardLink = useBoardLink()

  // Not a Link: the router keeps every Link inside the current Board, and this one leaves it.
  return (
    <a
      {...boardLink('/')}
      className="relative flex shrink-0 items-center gap-2"
      aria-label={version ? `fuda ${version}, all Boards` : 'fuda, all Boards'}
    >
      <Logo className="size-6" />
      {/* a fixed size, so the version moves nothing when it arrives */}
      <span className="hidden w-11 flex-col gap-0.5 leading-none header-sm:flex">
        <span className="text-base leading-none font-semibold tracking-tight">fuda</span>
        <span className="h-3 truncate text-2xs leading-none text-muted-foreground" title={version}>
          {version}
        </span>
      </span>
    </a>
  )
}

function Tabs() {
  const openTask = useOpenTaskId()
  const onBoard = useRouterState({ select: (s) => s.location.pathname === '/' })
  const taskOverBoard = onBoard && openTask !== undefined

  // Tabs that do not fit scroll; the extra px keeps the active tab's underline visible.
  return (
    <nav className="-mb-px flex h-[calc(100%+1px)] min-w-0 items-stretch overflow-x-auto pb-px [scrollbar-width:none] header-sm:ml-2">
      <Link
        to="/"
        // closing the Task keeps the filters, the sort order and the view
        search={taskOverBoard ? (prev) => ({ ...prev, task: undefined }) : {}}
        className={tabClass}
        activeOptions={{ exact: true, includeSearch: false }}
      >
        <TabLabel icon={LayoutGrid}>Board</TabLabel>
      </Link>
      <Link to="/insights" className={tabClass}>
        <TabLabel icon={ChartColumn}>Insights</TabLabel>
      </Link>
      <Link to="/archive" className={tabClass}>
        <TabLabel icon={Archive}>Archive</TabLabel>
      </Link>
      <Link to="/docs/$" params={{ _splat: '' }} className={tabClass}>
        <TabLabel icon={FileText}>Docs</TabLabel>
      </Link>
      <Link to="/guide/$" params={{ _splat: '' }} className={tabClass}>
        <TabLabel icon={BookOpen}>Guide</TabLabel>
      </Link>
    </nav>
  )
}

function BoardTools({ board }: { board?: BoardData }) {
  return (
    <>
      {board && board.problems.length > 0 && <ProblemsDrawer problems={board.problems} />}
      <CommandPalette />
      <SyncIndicator sync={board?.sync} />
    </>
  )
}

const rowClass = 'flex items-center gap-2 px-3 header-sm:gap-3 header-sm:px-4'
const rowEndClass = 'relative ml-auto flex shrink-0 items-center gap-2 header-sm:gap-3'

// Pressing the window bar closes an open menu, but not a dialog.
function keepDialogOpen(event: PointerEvent) {
  const menuOpen = document.querySelector('[data-radix-popper-content-wrapper]')
  const dialogOpen = document.querySelector('[data-slot="dialog-content"]')

  if (dialogOpen && !menuOpen) {
    event.stopPropagation()
  }
}

function MacHeader({ board }: { board?: BoardData }) {
  return (
    <header className="border-b border-border/70 bg-card">
      <div
        className={cn(
          rowClass,
          'relative h-(--window-bar-height) pl-(--window-buttons-width) header-sm:pl-(--window-buttons-width)',
        )}
      >
        {/* Stays clickable while a modal blocks the page, so the window can still be moved.
            Preventing the default stops text selection, which shows the typing cursor. */}
        <div
          className="pointer-events-auto absolute inset-0 cursor-default select-none [--wails-draggable:drag]"
          onPointerDown={keepDialogOpen}
          onMouseDown={(e) => e.preventDefault()}
        />
        <div className="absolute left-1/2 -translate-x-1/2">
          <WorkspacePicker board={board} />
        </div>
        <div className={rowEndClass}>
          <SettingsMenu />
          <AccountMenu />
        </div>
      </div>
      <div className={cn(rowClass, 'h-10')}>
        <HomeLink />
        <Tabs />
        <div className={rowEndClass}>
          <BoardTools board={board} />
        </div>
      </div>
    </header>
  )
}

function WebHeader({ board }: { board?: BoardData }) {
  return (
    <header className={cn(rowClass, 'h-12 border-b border-border/70 bg-card/80 backdrop-blur-md')}>
      <HomeLink />
      <WorkspacePicker board={board} />
      <Tabs />
      <div className={rowEndClass}>
        <BoardTools board={board} />
        <SettingsMenu />
        <AccountMenu />
      </div>
    </header>
  )
}

export function AppHeader({ board }: { board?: BoardData }) {
  // Container queries follow the zoom, which media queries ignore.
  return (
    <div data-slot="app-header" className="@container/header shrink-0">
      {isMacApp ? <MacHeader board={board} /> : <WebHeader board={board} />}
    </div>
  )
}
