import { useRouterState } from '@tanstack/react-router'
import { FileWarning } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useOpenTaskId } from '@/hooks/useTaskLinks'
import type { Problem } from '@/lib/api'
import { useBoardPath } from '@/lib/boardPath'

export function ProblemsDrawer({ problems }: { problems: Problem[] }) {
  const boardPath = useBoardPath()
  const pathname = useRouterState({ select: ({ location }) => location.pathname })
  const task = useOpenTaskId()
  const here = `${boardPath} ${pathname} ${task ?? ''}`
  const [open, setOpen] = useState(false)
  const [shownAt, setShownAt] = useState(here)

  // another page, Task or Board is what the person asked to see
  if (shownAt !== here) {
    setShownAt(here)
    setOpen(false)
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          className="border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-400 dark:hover:bg-amber-500/10 dark:hover:text-amber-400"
        >
          <FileWarning className="size-3.5" />
          {problems.length}
          <span className="hidden header-sm:inline">
            {problems.length === 1 ? 'problem' : 'problems'}
          </span>
        </Button>
      </SheetTrigger>
      <SheetContent
        className="w-full overflow-y-auto data-[side=right]:sm:max-w-lg"
        // a Task that opened meanwhile has taken the focus, and keeps it
        onCloseAutoFocus={(e) => {
          if (document.activeElement !== document.body) {
            e.preventDefault()
          }
        }}
      >
        <SheetHeader>
          <SheetTitle>Files fuda could not use</SheetTitle>
          <SheetDescription>
            These are not on the board. Fix them in the repo; the board picks them up on the next
            sync.
          </SheetDescription>
        </SheetHeader>
        <ul className="space-y-3 px-4 pb-4">
          {problems.map((p) => (
            <li
              key={p.path + p.reason}
              className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-500/30 dark:bg-amber-500/10"
            >
              <p className="font-mono text-xs break-all">{p.path}</p>
              <p className="mt-1 text-sm text-amber-900 dark:text-amber-400">{p.reason}</p>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  )
}
