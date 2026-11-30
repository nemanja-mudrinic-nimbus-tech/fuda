import { Link } from '@tanstack/react-router'
import { useContext } from 'react'
import { PanelLinksContext } from '@/lib/panelLinks'

export function TaskLink({ id }: { id: string }) {
  const panel = useContext(PanelLinksContext)

  return (
    <Link
      to="/"
      search={(prev) => ({ ...prev, task: id })}
      state={panel?.state}
      onClick={panel?.beforeFollow}
      className="font-mono text-xs text-primary underline-offset-2 hover:underline"
    >
      {id}
    </Link>
  )
}
