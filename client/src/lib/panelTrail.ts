import type { AnyRouter, HistoryState } from '@tanstack/react-router'

const scrollByEntry = new Map<string, number>()

export const panelLinkState = { fromPanelLink: true } as HistoryState

export function cameFromPanelLink(state: object): boolean {
  return 'fromPanelLink' in state
}

export function rememberPanelScroll(router: AnyRouter, from: Element) {
  const key = router.state.location.state.__TSR_key
  const panel = from.closest('[data-slot="sheet-content"]')

  if (key && panel) {
    scrollByEntry.set(key, panel.scrollTop)
  }
}

export function savedScroll(key: string | undefined): number {
  return (key && scrollByEntry.get(key)) || 0
}
