import type { ReactNode } from 'react'

export function DocHeader({ path, children }: { path: string; children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex min-h-12 items-center justify-between gap-2 border-b border-border bg-page px-4 py-2">
      <p className="min-w-0 truncate font-mono text-xs text-muted-foreground">docs/{path}</p>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}
