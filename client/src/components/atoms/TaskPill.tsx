import { Link } from '@tanstack/react-router'
import { useContext } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { Badge } from '@/components/ui/badge'
import { PanelLinksContext } from '@/lib/panelLinks'
import { useBoard } from '@/lib/queries'

export function TaskPill({ id }: { id: string }) {
  const panel = useContext(PanelLinksContext)
  const { data: board } = useBoard()

  return (
    <Hint label={board?.cards.find((c) => c.id === id)?.title ?? id}>
      <Badge asChild interactive variant="link">
        <Link
          // only the Task panel has a page to stay on; elsewhere (Docs) a Task opens over the Board
          to={panel ? '.' : '/'}
          search={(prev) => ({ ...prev, task: id })}
          state={panel?.state}
          onClick={panel?.beforeFollow}
        >
          <span className="truncate">{id}</span>
        </Link>
      </Badge>
    </Hint>
  )
}
