import { useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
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

const anywhere = () => true

export function useEditingSession({
  path,
  noun,
  local,
  source,
  draft,
  save,
  loadSource,
  leaves = anywhere,
}: {
  path: string
  noun: EditedNoun
  local: boolean
  source: DocSource
  draft?: Draft
  save: (content: string, version: string) => Promise<DocSaved>
  loadSource: () => Promise<DocSource>
  leaves?: (current: Place, next: Place) => boolean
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
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      leaves(current, next) &&
      !window.confirm(`You have unsaved changes to this ${noun}. Leave without saving?`),
    disabled: !unsavedDraft,
    enableBeforeUnload: false,
  })

  const discard = () => {
    if (snapshot.dirty && !window.confirm(`Discard your changes to this ${noun}?`)) {
      return
    }

    session.discard()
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

  return { session, snapshot, keepsDraft, unsavedDraft, discard, saveLocal, copyMine }
}
