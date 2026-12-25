import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { type Place, useUnsavedQuestions } from '@/hooks/useUnsavedQuestions'
import type { DocSaved, DocSource } from '@/lib/api'
import { useBoardPath } from '@/lib/boardPath'
import { useBoardApi } from '@/lib/queries'
import { DocSession, type EditedNoun } from '@/lib/docSession'
import { type Draft, type DraftFile, type DraftStore, indexedDbDrafts } from '@/lib/drafts'

let browserDrafts: DraftStore | undefined

function draftStore(): DraftStore {
  browserDrafts ??= indexedDbDrafts(indexedDB)

  return browserDrafts
}

export type Loaded =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; source: DocSource; draft?: Draft; files?: DraftFile[] }

export function useLoadedSource(
  path: string,
  load: () => Promise<DocSource>,
  withDraft: boolean,
): Loaded {
  const board = useBoardPath()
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
            .get(board, path)
            .catch(() => undefined)
        : undefined,
      withDraft
        ? draftStore()
            .files(board, path)
            .catch(() => [])
        : undefined,
    ]).then(
      ([source, draft, files]) => settle({ status: 'ready', source, draft, files }),
      () => settle({ status: 'unavailable' }),
    )

    return () => {
      stale = true
    }
  }, [board, path, load, withDraft])

  return loaded
}

export function useEditingSession({
  path,
  noun,
  local,
  source,
  draft,
  files,
  save,
  loadSource,
  missingMedia,
  leaves,
}: {
  path: string
  noun: EditedNoun
  local: boolean
  source: DocSource
  draft?: Draft
  files?: DraftFile[]
  save: (content: string, version: string, files: DraftFile[]) => Promise<DocSaved>
  loadSource: () => Promise<DocSource>
  missingMedia: (text: string, base: string) => string[]
  leaves: (current: Place, next: Place) => boolean
}) {
  const client = useQueryClient()
  const board = useBoardPath()
  const [refresh] = useState<{ timer?: ReturnType<typeof setTimeout> }>(() => ({}))
  const api = useBoardApi()
  const [session] = useState(
    () =>
      new DocSession({
        noun,
        mode: local ? 'autosave' : 'draft',
        board,
        path,
        source,
        draft,
        draftFiles: files,
        drafts: draftStore(),
        save,
        storeFile: async (name, blob) => {
          await api.addMedia(name, blob)
        },
        loadSource,
        missingMedia,
        onFileNotStored: (name) =>
          toast.warning(`${name} could not be kept in this browser`, {
            description: `It is lost when you close this ${noun} or reload. Save before that.`,
          }),
        onSaved: () => {
          clearTimeout(refresh.timer)
          refresh.timer = setTimeout(() => void client.invalidateQueries(), 1_500)
        },
      }),
  )
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const keepsDraft = !local
  const unsavedDraft = keepsDraft && (snapshot.dirty || snapshot.conflict !== undefined)

  // the session outlives the Board data that the check reads
  useEffect(() => {
    session.checkMediaWith(missingMedia)
  })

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
  const { askDiscard: discard, confirmation } = useUnsavedQuestions({
    noun,
    dirty: snapshot.dirty,
    unsavedDraft,
    leaves,
    onDiscard: () => session.discard(),
  })

  const escape = () => {
    if (!unsavedDraft) {
      return false
    }

    if (!snapshot.conflict && snapshot.saveState !== 'saving') {
      discard()
    }

    return true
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

  return { session, snapshot, keepsDraft, discard, escape, confirmation, saveLocal, copyMine }
}
