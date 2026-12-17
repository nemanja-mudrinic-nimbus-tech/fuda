import { Link, useRouter } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Column, EpicMap } from '@/lib/api'
import { boardHref } from '@/lib/boardPath'
import { progressRows } from '@/lib/epicMaps'
import { useLinks } from '@/lib/queries'

const LiveMarkdownEditor = lazy(() =>
  import('@/components/organisms/LiveMarkdownEditor').then((m) => ({
    default: m.LiveMarkdownEditor,
  })),
)

const ignore = () => {}

export function EpicMapDialog({
  map,
  columns,
  open,
  onOpenChange,
}: {
  map: EpicMap
  columns: Column[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const links = useLinks()
  const router = useRouter()

  const openLink = (href: string) => {
    if (/^https?:/.test(href)) {
      window.open(href, '_blank', 'noreferrer')
    } else {
      onOpenChange(false)
      void router.navigate({ href: boardHref(href) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Map: {map.epic}</DialogTitle>
          <DialogDescription>Tasks of this epic per column.</DialogDescription>
        </DialogHeader>
        <dl className="grid auto-cols-[minmax(7rem,1fr)] grid-flow-col gap-2 overflow-x-auto pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {progressRows(map, columns).map((row) => (
            <div key={row.name} className="rounded-lg border border-border px-3 py-1.5">
              <dt className="text-xs text-muted-foreground">{row.name}</dt>
              <dd className="text-lg font-semibold tabular-nums">{row.count}</dd>
            </div>
          ))}
        </dl>
        {links && (
          <>
            <Suspense fallback={null}>
              <LiveMarkdownEditor
                text={map.body}
                revision={0}
                readOnly
                docPath={map.path}
                links={links}
                onChange={ignore}
                onBlur={ignore}
                onEscape={ignore}
                onOpenLink={openLink}
              />
            </Suspense>
            <Link
              to="/docs/$"
              params={{ _splat: map.path.slice(links.docsRoot.length + 1) }}
              className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              onClick={() => onOpenChange(false)}
            >
              Open in docs
            </Link>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
