import { useBlocker } from '@tanstack/react-router'
import { useEffect } from 'react'
import type { Confirmation } from '@/components/molecules/ConfirmDialog'
import { useQuestion } from '@/hooks/useQuestion'
import type { EditedNoun } from '@/lib/docSession'

export type Place = { pathname: string; search: object }

type Kind = 'discard' | 'leave'

function questionText(kind: Kind, noun: EditedNoun) {
  if (kind === 'discard') {
    return {
      title: `Discard your changes to this ${noun}?`,
      description: 'The text goes back to the version on the Board. You cannot undo this.',
      cancelLabel: 'Keep editing',
      confirmLabel: 'Discard',
      destructive: true,
    }
  }

  return {
    title: 'Leave without saving?',
    description: `Your changes to this ${noun} are not on the Board yet. They are kept as a draft in this browser.`,
    cancelLabel: 'Stay',
    confirmLabel: 'Leave',
    destructive: false,
  }
}

export function useUnsavedQuestions({
  noun,
  dirty,
  unsavedDraft,
  leaves,
  onDiscard,
}: {
  noun: EditedNoun
  dirty: boolean
  unsavedDraft: boolean
  leaves: (current: Place, next: Place) => boolean
  onDiscard: () => void
}) {
  const { about: kind = 'discard', open, ask, answer, dismiss } = useQuestion<Kind>()
  const stillUnsaved = kind === 'leave' ? unsavedDraft : dirty

  // a Save or a refresh under the open question leaves nothing to ask about
  useEffect(() => {
    if (open && !stillUnsaved) {
      answer(kind === 'leave')
    }
  }, [open, stillUnsaved, kind, answer])

  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (!leaves(current, next)) {
        if (kind === 'leave') {
          dismiss()
        }

        return false
      }

      return ask('leave').then((leave) => !leave)
    },
    disabled: !unsavedDraft,
    enableBeforeUnload: false,
  })

  const confirmation: Confirmation = {
    ...questionText(kind, noun),
    open,
    onCancel: () => answer(false),
    onConfirm: () => answer(true),
  }

  const askDiscard = () => {
    if (!dirty) {
      onDiscard()

      return
    }

    void ask('discard').then((confirmed) => {
      if (confirmed) {
        onDiscard()
      }
    })
  }

  return { askDiscard, confirmation }
}
