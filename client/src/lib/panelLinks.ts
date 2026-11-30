import { createContext } from 'react'
import type { HistoryState } from '@tanstack/react-router'

export type PanelLinks = { state: HistoryState; beforeFollow: () => void }

export const PanelLinksContext = createContext<PanelLinks | undefined>(undefined)
