import { Link2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { CopyButton } from '@/components/molecules/CopyButton'
import { useBoardPath } from '@/lib/boardPath'
import { fudaLink } from '@/lib/fudaLinks'

export function DocHeader({
  path,
  exists,
  children,
}: {
  path: string
  exists: boolean
  children?: ReactNode
}) {
  const board = useBoardPath()
  const link = exists ? fudaLink(board, { doc: path }) : undefined

  return (
    <div className="sticky top-0 z-10 flex min-h-12 items-center justify-between gap-2 border-b border-border bg-page px-4 py-2">
      <div className="flex min-w-0 items-center gap-1 text-xs">
        <p className="min-w-0 truncate font-mono text-muted-foreground">docs/{path}</p>
        {link && <CopyButton key={path} text={link} label="Copy link" icon={Link2} />}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}
