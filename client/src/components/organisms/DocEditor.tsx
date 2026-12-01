import { useQueryClient } from '@tanstack/react-query'
import { useBlocker, useRouter } from '@tanstack/react-router'
import { Loader2Icon } from 'lucide-react'
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { SaveStateDot } from '@/components/atoms/SaveStateDot'
import { DocHeader } from '@/components/molecules/DocHeader'
import { LiveMarkdownEditor } from '@/components/organisms/LiveMarkdownEditor'
import { Button } from '@/components/ui/button'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { api, type DocSource } from '@/lib/api'
import { BOARD_PREFIX, boardHref } from '@/lib/boardPath'
import { DocSession } from '@/lib/docSession'
import { type Draft, type DraftStore, indexedDbDrafts } from '@/lib/drafts'
import type { LinkData } from '@/lib/markdown'

const leavePrompt = 'You have unsaved changes to this doc. Leave without saving?'
const discardPrompt = 'Discard your changes to this doc?'

let browserDrafts: DraftStore | undefined

function draftStore(): DraftStore {
  browserDrafts ??= indexedDbDrafts(indexedDB)

  return browserDrafts
}

type Loaded =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; source: DocSource; draft?: Draft }

function useLoadedDoc(path: string, withDraft: boolean): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })

  useEffect(() => {
    let stale = false
    const settle = (next: Loaded) => {
      if (!stale) {
        setLoaded(next)
      }
    }

    Promise.all([
      api.docSource(path),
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
  }, [path, withDraft])

  return loaded
}

function openLink(href: string, navigate: (href: string) => void) {
  if (/^https?:/.test(href)) {
    window.open(href, '_blank', 'noreferrer')
  } else {
    navigate(boardHref(href))
  }
}

function EditingSession({
  path,
  links,
  local,
  source,
  draft,
  footer,
}: {
  path: string
  links: LinkData
  local: boolean
  source: DocSource
  draft?: Draft
  footer?: ReactNode
}) {
  const client = useQueryClient()
  const router = useRouter()
  const [refresh] = useState<{ timer?: ReturnType<typeof setTimeout> }>(() => ({}))
  const [session] = useState(
    () =>
      new DocSession({
        mode: local ? 'autosave' : 'draft',
        board: BOARD_PREFIX,
        path,
        source,
        draft,
        drafts: draftStore(),
        save: (content, version) => api.saveDoc({ path, version, content }),
        loadSource: () => api.docSource(path),
        onSaved: () => {
          clearTimeout(refresh.timer)
          refresh.timer = setTimeout(() => void client.invalidateQueries(), 1_500)
        },
      }),
  )
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const keepsDraft = !local
  const unsavedDraft = keepsDraft && (snapshot.dirty || snapshot.conflict !== undefined)
  const failed = snapshot.saveState === 'failed'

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
    shouldBlockFn: () => !window.confirm(leavePrompt),
    disabled: !unsavedDraft,
    enableBeforeUnload: false,
  })

  const discard = () => {
    if (snapshot.dirty && !window.confirm(discardPrompt)) {
      return
    }

    session.discard()
  }

  const leaveEditor = () => {
    if (local) {
      void session.save()
    }
  }

  const escape = () => {
    if (unsavedDraft && !snapshot.conflict) {
      discard()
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

  return (
    <>
      <DocHeader path={path}>
        <SaveStateDot state={snapshot.saveState} />
        {keepsDraft && !snapshot.conflict && (snapshot.dirty || failed) && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={discard}
              disabled={snapshot.saveState === 'saving'}
            >
              Discard
            </Button>
            <Button
              size="sm"
              onClick={() => void session.save()}
              disabled={snapshot.saveState === 'saving'}
            >
              {snapshot.saveState === 'saving' && <Loader2Icon className="animate-spin" />}
              {snapshot.saveState === 'saving' ? 'Saving…' : 'Save'}
            </Button>
          </>
        )}
      </DocHeader>
      {failed && snapshot.failure && !snapshot.conflict && (
        <p role="alert" className="px-4 pt-3 text-sm text-destructive">
          {snapshot.failure}
        </p>
      )}
      {snapshot.conflict && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 text-sm text-destructive"
        >
          <p className="min-w-0 flex-1">
            {snapshot.failure} Your changes did not merge with it, so this page now shows the latest
            version. Copy your changes before you use it.
          </p>
          <Button variant="outline" size="sm" onClick={copyMine}>
            Copy my changes
          </Button>
          <Button variant="outline" size="sm" onClick={() => session.discard()}>
            Use the latest version
          </Button>
        </div>
      )}
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-6">
        <LiveMarkdownEditor
          text={snapshot.text}
          revision={snapshot.revision}
          readOnly={snapshot.conflict !== undefined}
          docPath={`${links.docsRoot}/${path}`}
          links={links}
          onChange={(text) => session.edit(text)}
          onBlur={leaveEditor}
          onEscape={escape}
          onOpenLink={(href) => openLink(href, (to) => void router.navigate({ href: to }))}
        />
        {footer}
      </div>
    </>
  )
}

export default function DocEditor({
  path,
  links,
  local,
  fallback,
  footer,
}: {
  path: string
  links: LinkData
  local: boolean
  fallback: ReactNode
  footer?: ReactNode
}) {
  const loaded = useLoadedDoc(path, !local)

  if (loaded.status === 'unavailable') {
    return fallback
  }

  if (loaded.status === 'loading') {
    return (
      <>
        <DocHeader path={path} />
        <Loader2Icon
          aria-label="Loading doc"
          className="mx-auto mt-16 animate-spin text-muted-foreground"
        />
      </>
    )
  }

  return (
    <EditingSession
      path={path}
      links={links}
      local={local}
      source={loaded.source}
      draft={loaded.draft}
      footer={footer}
    />
  )
}
