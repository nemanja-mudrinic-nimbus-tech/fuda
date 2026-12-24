import { useRouter } from '@tanstack/react-router'
import { Loader2Icon } from 'lucide-react'
import { type ReactNode, type RefObject, useCallback } from 'react'
import { ConfirmDialog } from '@/components/molecules/ConfirmDialog'
import { DocHeader } from '@/components/molecules/DocHeader'
import { SaveAlerts } from '@/components/molecules/SaveAlerts'
import { SaveControls } from '@/components/molecules/SaveControls'
import { LiveMarkdownEditor } from '@/components/organisms/LiveMarkdownEditor'
import { useEditingSession, useLoadedSource } from '@/hooks/useEditingSession'
import type { Place } from '@/hooks/useUnsavedQuestions'
import type { DocSource } from '@/lib/api'
import { openLink, useBoardPath } from '@/lib/boardPath'
import type { Draft } from '@/lib/drafts'
import type { LinkData } from '@/lib/markdown'
import { useBoardApi } from '@/lib/queries'

function leavesDoc(current: Place, next: Place): boolean {
  return current.pathname !== next.pathname
}

function EditingSession({
  path,
  links,
  local,
  source,
  draft,
  footer,
  pageRef,
}: {
  path: string
  links: LinkData
  local: boolean
  source: DocSource
  draft?: Draft
  footer?: ReactNode
  pageRef: RefObject<HTMLElement | null>
}) {
  const router = useRouter()
  const board = useBoardPath()
  const api = useBoardApi()
  const { session, snapshot, keepsDraft, discard, escape, confirmation, saveLocal, copyMine } =
    useEditingSession({
      path,
      noun: 'doc',
      local,
      source,
      draft,
      save: (content, version) => api.saveDoc({ path, version, content }),
      loadSource: () => api.docSource(path),
      leaves: leavesDoc,
    })

  return (
    <>
      <DocHeader path={path} exists>
        <SaveControls
          snapshot={snapshot}
          keepsDraft={keepsDraft}
          onDiscard={discard}
          onSave={() => void session.save()}
        />
      </DocHeader>
      <SaveAlerts
        snapshot={snapshot}
        noun="doc"
        onCopy={copyMine}
        onUseLatest={() => session.discard()}
      />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-6">
        <LiveMarkdownEditor
          text={snapshot.text}
          revision={snapshot.revision}
          readOnly={snapshot.conflict !== undefined}
          docPath={`${links.docsRoot}/${path}`}
          links={links}
          onChange={(text) => session.edit(text)}
          onBlur={saveLocal}
          onEscape={escape}
          onOpenLink={(href) => openLink(board, href, (to) => void router.navigate({ href: to }))}
        />
        {footer}
      </div>
      <ConfirmDialog {...confirmation} fallbackFocus={() => pageRef.current} />
    </>
  )
}

export default function DocEditor({
  path,
  links,
  local,
  fallback,
  footer,
  pageRef,
}: {
  path: string
  links: LinkData
  local: boolean
  fallback: ReactNode
  footer?: ReactNode
  pageRef: RefObject<HTMLElement | null>
}) {
  const api = useBoardApi()
  const load = useCallback(() => api.docSource(path), [api, path])
  const loaded = useLoadedSource(path, load, !local)

  if (loaded.status === 'unavailable') {
    return fallback
  }

  if (loaded.status === 'loading') {
    return (
      <>
        <DocHeader path={path} exists={false} />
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
      pageRef={pageRef}
    />
  )
}
