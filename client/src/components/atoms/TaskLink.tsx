import { Link, useRouter } from '@tanstack/react-router'
import { panelLinkState, rememberPanelScroll } from '@/lib/panelTrail'

export function TaskLink({ id, inPanel }: { id: string; inPanel?: boolean }) {
  const router = useRouter()

  return (
    <Link
      to="/"
      search={(prev) => ({ ...prev, task: id })}
      state={inPanel ? panelLinkState : undefined}
      onClick={(e) => inPanel && rememberPanelScroll(router, e.currentTarget)}
      className="font-mono text-xs text-primary underline-offset-2 hover:underline"
    >
      {id}
    </Link>
  )
}
