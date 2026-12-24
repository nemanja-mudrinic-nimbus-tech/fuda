import { useBlocker } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { Confirmation } from '@/components/molecules/ConfirmDialog'
import type { EditedNoun } from '@/lib/docSession'

export type Place = { pathname: string; search: object }

type Question = { kind: 'discard' } | { kind: 'leave'; answer: (leave: boolean) => void }

// stands in for the resolver of a replaced question, which must stay unanswered for good: after
// Back, every answered question moves the history again
const unanswered: Question = { kind: 'leave', answer: () => {} }

function questionText(kind: Question['kind'], noun: EditedNoun) {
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
  const [{ question, open }, setAsked] = useState<{ question: Question; open: boolean }>({
    question: { kind: 'discard' },
    open: false,
  })
  const stillUnsaved = question.kind === 'leave' ? unsavedDraft : dirty

  if (open && !stillUnsaved) {
    setAsked({ question, open: false })
  }

  // a Save or a refresh under the open question leaves nothing to ask about
  useEffect(() => {
    if (!unsavedDraft && question.kind === 'leave') {
      question.answer(true)
    }
  }, [unsavedDraft, question])

  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (!leaves(current, next)) {
        setAsked((last) =>
          last.question.kind === 'leave' ? { question: unanswered, open: false } : last,
        )

        return false
      }

      return new Promise<boolean>((block) => {
        setAsked({ question: { kind: 'leave', answer: (leave) => block(!leave) }, open: true })
      })
    },
    disabled: !unsavedDraft,
    enableBeforeUnload: false,
  })

  const answer = (confirmed: boolean) => {
    setAsked({ question, open: false })

    if (question.kind === 'leave') {
      question.answer(confirmed)
    } else if (confirmed) {
      onDiscard()
    }
  }

  const confirmation: Confirmation = {
    ...questionText(question.kind, noun),
    open,
    onCancel: () => answer(false),
    onConfirm: () => answer(true),
  }

  const askDiscard = () => {
    if (dirty) {
      setAsked({ question: { kind: 'discard' }, open: true })
    } else {
      onDiscard()
    }
  }

  return { askDiscard, confirmation }
}
