import { useRouterState } from '@tanstack/react-router'
import { Fragment, useState } from 'react'
import { Check, ChevronsUpDown, ExternalLink } from 'lucide-react'
import { HostIcon } from '@/components/atoms/HostIcon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useBoardLink } from '@/hooks/useBoardLink'
import type { BoardData } from '@/lib/api'
import { switchAddress, useBoardPath } from '@/lib/boardPath'
import { isMacApp } from '@/lib/desktop'
import { type BoardListData, grantAccessUrl, groupBoards, pickerButtonLabel } from '@/lib/hosts'
import { useBoardListing } from '@/lib/queries'
import { cn } from '@/lib/utils'

const pickerShape = 'h-8 w-46 shrink-0 rounded-lg'

function BoardMenu({ data, board }: { data: BoardListData; board?: BoardData }) {
  const open = useBoardPath()
  const address = useRouterState({ select: (state) => state.location.publicHref })
  const boardLink = useBoardLink()
  const [menuOpen, setMenuOpen] = useState(false)
  const listed = data.boards.find((entry) => entry.path === open)
  const host = board?.origin.host ?? listed?.host
  const label = pickerButtonLabel(board, listed)
  const grantAccess = grantAccessUrl(data)

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn(pickerShape, 'shadow-xs')}
          aria-label="Switch Board"
          title={board ? `${label} · ${board.sync.branch.branch}` : label}
        >
          {host && <HostIcon host={host} className="size-3.5 shrink-0" />}
          <span className="min-w-0 flex-1 truncate text-left font-medium">{label}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        {groupBoards(data.boards).map((group, index) => (
          <Fragment key={group.host}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
            {group.boards.map((entry) => {
              const current = entry.path === open
              const link = boardLink(current ? address : switchAddress(address, entry.path))

              return (
                <Fragment key={entry.path}>
                  <DropdownMenuItem asChild className="gap-2">
                    <a
                      href={link.href}
                      // taking the click over also keeps the menu from closing on its own
                      onClick={(event) => {
                        link.onClick(event)
                        setMenuOpen(false)
                      }}
                      aria-current={current ? 'true' : undefined}
                    >
                      <HostIcon host={entry.host} className="size-3.5 shrink-0" />
                      <span className="truncate">{entry.title}</span>
                      {current && <Check className="ml-auto size-3.5" />}
                    </a>
                  </DropdownMenuItem>
                  {current && board?.origin.url && (
                    <DropdownMenuItem asChild className="gap-2 pl-7 text-muted-foreground">
                      <a href={board.origin.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-3.5" />
                        Open repo
                      </a>
                    </DropdownMenuItem>
                  )}
                </Fragment>
              )
            })}
          </Fragment>
        ))}
        {grantAccess && (
          <>
            {data.boards.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem asChild className="gap-2 text-muted-foreground">
              <a href={grantAccess} target="_blank" rel="noreferrer">
                Repo not showing? Configure on GitHub
                <ExternalLink className="size-3.5" />
              </a>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function WorkspacePicker({ board }: { board?: BoardData }) {
  const { data, isError } = useBoardListing()

  // the place is held until there turns out to be nothing to show
  if (data ? data.boards.length === 0 && data.hosts.length === 0 : isError) {
    return null
  }

  return (
    <>
      {!isMacApp && <span className="hidden text-border header-sm:inline">/</span>}
      {data ? (
        <BoardMenu data={data} board={board} />
      ) : (
        <div className={cn(pickerShape, 'animate-pulse bg-muted')} aria-hidden="true" />
      )}
    </>
  )
}
