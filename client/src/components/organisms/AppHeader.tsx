import { Link } from '@tanstack/react-router'
import { Archive, BookOpen, ChartColumn, FileText, LayoutGrid, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '@/components/atoms/Logo'
import { AccountMenu } from '@/components/molecules/AccountMenu'
import { SyncIndicator } from '@/components/molecules/SyncIndicator'
import { SettingsMenu } from '@/components/molecules/SettingsMenu'
import { WorkspacePicker } from '@/components/molecules/WorkspacePicker'
import { CommandPalette } from '@/components/organisms/CommandPalette'
import { ProblemsDrawer } from '@/components/organisms/ProblemsDrawer'
import type { BoardData } from '@/lib/api'
import { cn } from '@/lib/utils'

const tabClass = cn(
  'relative flex h-full items-center gap-1.5 px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2 @min-[40rem]/header:px-2.5',
  'data-[status=active]:text-foreground data-[status=active]:after:absolute data-[status=active]:after:inset-x-2',
  'data-[status=active]:after:-bottom-px data-[status=active]:after:h-0.5 data-[status=active]:after:rounded-full data-[status=active]:after:bg-primary',
)

function TabLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <Icon className="size-4 @min-[40rem]/header:hidden" aria-hidden="true" />
      <span className="sr-only @min-[40rem]/header:not-sr-only">{children}</span>
    </>
  )
}

export function AppHeader({ board }: { board?: BoardData }) {
  // Container queries follow the zoom, which media queries ignore.
  return (
    <div className="@container/header shrink-0">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-card/80 px-3 backdrop-blur-md @min-[40rem]/header:gap-3 @min-[40rem]/header:px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="fuda">
          <Logo className="size-6" />
          <span className="hidden text-[0.9375rem] font-semibold tracking-tight @min-[40rem]/header:inline">
            fuda
          </span>
        </Link>
        <WorkspacePicker board={board} />
        {/* Tabs that do not fit scroll; the extra px keeps the active tab's underline visible. */}
        <nav className="-mb-px flex h-[calc(100%+1px)] min-w-0 items-stretch overflow-x-auto pb-px [scrollbar-width:none] @min-[40rem]/header:ml-2">
          <Link to="/" className={tabClass} activeOptions={{ exact: true, includeSearch: false }}>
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
        <div className="ml-auto flex shrink-0 items-center gap-2 @min-[40rem]/header:gap-3">
          <CommandPalette />
          {board && <ProblemsDrawer problems={board.problems} />}
          {board && <SyncIndicator sync={board.sync} />}
          <SettingsMenu />
          <AccountMenu />
        </div>
      </header>
    </div>
  )
}
