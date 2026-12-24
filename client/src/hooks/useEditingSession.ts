import { useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import type { Confirmation } from '@/components/molecules/ConfirmDialog'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import type { DocSaved, DocSource } from '@/lib/api'
import { BOARD_PREFIX } from '@/lib/boardPath'
import { DocSession, type EditedNoun } from '@/lib/docSession'
import { type Draft, type DraftStore, indexedDbDrafts } from '@/lib/drafts'

let browserDrafts: DraftStore | undefined

function draftStore(): DraftStore {
  browserDrafts ??= indexedDbDrafts(indexedDB)

  return browserDrafts
}

export type Loaded =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; source: DocSource; draft?: Draft }

export function useLoadedSource(
  path: string,
  load: () => Promise<DocSource>,
  withDraft: boolean,
): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })

  useEffect(() => {
    let stale = false
    const settle = (next: Loaded) => {
      if (!stale) {
        setLoaded(next)
      }
    }

    Promise.all([
      load(),
      withDraft
        ? draftStore()
            .get(BOARD_PREFIX, path)
            .catch(() => undefined)
        : undefined,
    ]).then(
      ([source, draft]) => settle({ status: 'ready', source, draft }),
      () => settle({ status: 'unavailable' }),
    )

    return () => {
      stale = true
    }
  }, [path, load, withDraft])

  return loaded
}

export type Place = { pathname: string; search: object }

type Question = 'discard' | 'leave'

function questionText(question: Question, noun: EditedNoun) {
  if (question === 'discard') {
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

export function useEditingSession({
  path,
  noun,
  local,
  source,
  draft,
  save,
  loadSource,
  leaves,
}: {
  path: string
  noun: EditedNoun
  local: boolean
  source: DocSource
  draft?: Draft
  save: (content: string, version: string) => Promise<DocSaved>
  loadSource: () => Promise<DocSource>
  leaves: (current: Place, next: Place) => boolean
}) {
  const client = useQueryClient()
  const [refresh] = useState<{ timer?: ReturnType<typeof setTimeout> }>(() => ({}))
  const [session] = useState(
    () =>
      new DocSession({
        noun,
        mode: local ? 'autosave' : 'draft',
        board: BOARD_PREFIX,
        path,
        source,
        draft,
        drafts: draftStore(),
        save,
        loadSource,
        onSaved: () => {
          clearTimeout(refresh.timer)
          refresh.timer = setTimeout(() => void client.invalidateQueries(), 1_500)
        },
      }),
  )
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const keepsDraft = !local
  const unsavedDraft = keepsDraft && (snapshot.dirty || snapshot.conflict !== undefined)

  useEffect(
    () => () => {
      session.dispose()

      if (refresh.timer) {
        clearTimeout(refresh.timer)
        void client.invalidateQueries()
      }
    },
    [session, client, refresh],
  )
  useLeaveWarning(unsavedDraft)

  const [asked, setAsked] = useState<{ question: Question; open: boolean }>({
    question: 'discard',
    open: false,
  })
  const answerLeave = useRef<(leave: boolean) => void>(undefined)
  const stillUnsaved = asked.question === 'leave' ? unsavedDraft : snapshot.dirty

  if (asked.open && !stillUnsaved) {
    setAsked({ ...asked, open: false })
  }

  // a Save or a refresh under the open question leaves nothing to ask about
  useEffect(() => {
    if (!unsavedDraft) {
      answerLeave.current?.(true)
      answerLeave.current = undefined
    }
  }, [unsavedDraft])

  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      // An open question is replaced by this navigation and stays unanswered for good: after
      // Back, every answered question moves the history again.
      answerLeave.current = undefined

      if (!leaves(current, next)) {
        setAsked((last) => (last.question === 'leave' ? { ...last, open: false } : last))

        return false
      }

      setAsked({ question: 'leave', open: true })

      return new Promise<boolean>((block) => {
        answerLeave.current = (leave) => block(!leave)
      })
    },
    disabled: !unsavedDraft,
    enableBeforeUnload: false,
  })

  const answer = (confirmed: boolean) => {
    setAsked({ ...asked, open: false })

    if (asked.question === 'leave') {
      answerLeave.current?.(confirmed)
      answerLeave.current = undefined
    } else if (confirmed) {
      session.discard()
    }
  }

  const confirmation: Confirmation = {
    ...questionText(asked.question, noun),
    open: asked.open,
    onCancel: () => answer(false),
    onConfirm: () => answer(true),
  }

  const discard = () => {
    if (snapshot.dirty) {
      setAsked({ question: 'discard', open: true })
    } else {
      session.discard()
    }
  }

  const saveLocal = () => {
    if (local) {
      void session.save()
    }
  }

  const copyMine = () => {
    if (!snapshot.conflict) {
      return
    }

    void navigator.clipboard
      .writeText(snapshot.conflict.mine)
      .then(() => toast.success('Your changes are on the clipboard'))
      .catch(() => toast.error('Your changes could not be copied'))
  }

  return { session, snapshot, keepsDraft, unsavedDraft, discard, confirmation, saveLocal, copyMine }
}
