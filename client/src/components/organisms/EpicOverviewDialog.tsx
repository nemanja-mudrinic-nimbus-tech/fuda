import { Link, useRouter } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Column, EpicOverview } from '@/lib/api'
import { openLink, useBoardPath } from '@/lib/boardPath'
import { progressRows } from '@/lib/epicOverviews'
import { useLinks } from '@/lib/queries'
import { cn } from '@/lib/utils'

const LiveMarkdownEditor = lazy(() =>
  import('@/components/organisms/LiveMarkdownEditor').then((m) => ({
    default: m.LiveMarkdownEditor,
  })),
)

const ignore = () => {}

const SKELETON_LINES = ['h-5 w-1/3', 'w-full', 'w-11/12', 'w-2/3', 'h-5 w-1/4', 'w-full', 'w-3/4']

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-3 py-1" aria-hidden="true">
      {SKELETON_LINES.map((size, index) => (
        <div key={index} className={cn('h-3.5 animate-pulse rounded-sm bg-muted', size)} />
      ))}
    </div>
  )
}

function taskOf(href: string): string | undefined {
  if (/^https?:/.test(href)) {
    return undefined
  }

  return new URL(href, window.location.origin).searchParams.get('task') ?? undefined
}

export function EpicOverviewDialog({
  overview,
  columns,
  open,
  onOpenChange,
}: {
  overview: EpicOverview
  columns: Column[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const links = useLinks()
  const router = useRouter()
  const board = useBoardPath()
  const docPath =
    links && overview.path.startsWith(`${links.docsRoot}/`)
      ? overview.path.slice(links.docsRoot.length + 1)
      : undefined

  const follow = (href: string) => {
    const task = taskOf(href)

    if (task) {
      onOpenChange(false)
      void router.navigate({ to: '/', search: (prev) => ({ ...prev, task }) })

      return
    }

    openLink(board, href, (to) => {
      onOpenChange(false)
      void router.navigate({ href: to })
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader className="pr-16">
          <DialogTitle>Overview: {overview.epic}</DialogTitle>
          <DialogDescription>Tasks of this epic per column.</DialogDescription>
        </DialogHeader>
        <dl
          tabIndex={0}
          aria-label="Task count per column"
          className="grid shrink-0 auto-cols-[minmax(7rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {progressRows(overview, columns).map((row) => (
            <div key={row.name} className="rounded-lg border border-border px-3 py-1.5">
              <dt className="text-xs text-muted-foreground">{row.name}</dt>
              <dd className="text-lg font-semibold tabular-nums">{row.count}</dd>
            </div>
          ))}
        </dl>
        <div
          role="region"
          tabIndex={0}
          aria-label="Overview text"
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {links ? (
            <Suspense fallback={<OverviewSkeleton />}>
              <LiveMarkdownEditor
                key={overview.body}
                text={overview.body}
                revision={0}
                readOnly
                docPath={overview.path}
                links={links}
                onChange={ignore}
                onBlur={ignore}
                onEscape={ignore}
                onOpenLink={follow}
              />
            </Suspense>
          ) : (
            <OverviewSkeleton />
          )}
        </div>
        {docPath !== undefined && (
          <Hint label="Open in Docs">
            <Button asChild variant="ghost" size="icon-sm" className="absolute top-2 right-10">
              <Link
                to="/docs/$"
                params={{ _splat: docPath }}
                aria-label="Open in Docs"
                onClick={() => onOpenChange(false)}
              >
                <FileText />
              </Link>
            </Button>
          </Hint>
        )}
      </DialogContent>
    </Dialog>
  )
}
