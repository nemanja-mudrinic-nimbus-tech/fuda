import { useMutationState, useQueryClient, type Mutation } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import type { Confirmation } from '@/components/molecules/ConfirmDialog'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { useQuestion } from '@/hooks/useQuestion'
import { boardOfAddress } from '@/lib/boardPath'
import { isSave } from '@/lib/queries'

type Saves = Mutation<unknown, Error, unknown, unknown>[]

function questionText(saves: Saves) {
  const statuses = saves.map((save) => save.state.status)
  const many = saves.length > 1

  if (statuses.includes('pending')) {
    return {
      title: many ? 'Changes are still saving' : 'A change is still saving',
      description: 'Saving goes on if you switch. If it fails, a message says so.',
    }
  }

  if (statuses.includes('error')) {
    return {
      title: many ? 'A change was not saved' : 'The change was not saved',
      description: 'The card went back.',
    }
  }

  return {
    title: many ? 'The changes were saved' : 'The change was saved',
    description: 'Nothing is left to wait for.',
  }
}

// For the saves of every Board: they go on after a switch, and end when the window closes.
export function useSavingQuestion(): Confirmation {
  const router = useRouter()
  const client = useQueryClient()
  const { about: saves = [], open, ask, answer, dismiss } = useQuestion<Saves>()
  const statuses = useMutationState({
    filters: { predicate: (mutation) => isSave(mutation) },
    select: (mutation) => mutation.state.status,
  })
  useLeaveWarning(statuses.includes('pending'))

  // not useBlocker: the router calls both the Board list and the Board tab "/"
  useEffect(
    () =>
      router.history.block({
        enableBeforeUnload: false,
        blockerFn: ({ currentLocation, nextLocation }) => {
          const board = boardOfAddress(currentLocation.pathname)
          const saves =
            board && board !== boardOfAddress(nextLocation.pathname)
              ? client.getMutationCache().findAll({
                  predicate: (m) => m.state.status === 'pending' && isSave(m, board),
                })
              : []

          if (saves.length === 0) {
            dismiss()

            return false
          }

          return ask(saves).then((leave) => !leave)
        },
      }),
    [router, client, ask, dismiss],
  )

  return {
    ...questionText(saves),
    cancelLabel: 'Stay',
    confirmLabel: 'Switch anyway',
    destructive: false,
    open,
    onCancel: () => answer(false),
    onConfirm: () => answer(true),
  }
}
