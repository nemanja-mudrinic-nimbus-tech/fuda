import { useMutationState, useQueryClient, type Mutation } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { Confirmation } from '@/components/molecules/ConfirmDialog'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { boardOfAddress } from '@/lib/boardPath'
import { isSave } from '@/lib/queries'

type Question = {
  saves: Mutation<unknown, Error, unknown, unknown>[]
  answer: (leave: boolean) => void
}

function questionText(saves: Question['saves']) {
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
  const [{ question, open }, setAsked] = useState<{ question?: Question; open: boolean }>({
    open: false,
  })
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

          if (!board || board === boardOfAddress(nextLocation.pathname)) {
            return false
          }

          const saves = client
            .getMutationCache()
            .findAll({ predicate: (m) => m.state.status === 'pending' && isSave(m, board) })

          if (saves.length === 0) {
            return false
          }

          return new Promise<boolean>((block) => {
            setAsked({ question: { saves, answer: (leave) => block(!leave) }, open: true })
          })
        },
      }),
    [router, client],
  )

  const answer = (leave: boolean) => {
    setAsked({ question, open: false })
    question?.answer(leave)
  }

  return {
    ...questionText(question?.saves ?? []),
    cancelLabel: 'Stay',
    confirmLabel: 'Switch anyway',
    destructive: false,
    open,
    onCancel: () => answer(false),
    onConfirm: () => answer(true),
  }
}
