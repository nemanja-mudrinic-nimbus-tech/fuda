import { useNavigate } from '@tanstack/react-router'
import { useContext } from 'react'
import { PanelLinksContext } from '@/lib/panelLinks'

// The Board and the Archive both show the Task panel, so opening a Task keeps the current page.
export function useOpenTask() {
  const navigate = useNavigate()

  return (task: string | undefined) => {
    void navigate({ to: '.', search: (prev) => ({ ...prev, task }) })
  }
}

export function useFollowTask() {
  const navigate = useNavigate()
  const panel = useContext(PanelLinksContext)

  return (task: string) => {
    panel?.beforeFollow()
    void navigate({
      to: panel ? '.' : '/',
      search: (prev) => ({ ...prev, task }),
      state: panel?.state,
    })
  }
}
