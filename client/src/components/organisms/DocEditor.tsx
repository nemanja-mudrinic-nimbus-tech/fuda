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
import { openLink } from '@/lib/boardPath'
import type { Draft, DraftFile } from '@/lib/drafts'
import { type LinkData, missingMedia } from '@/lib/markdown'
import { useBoardApi } from '@/lib/queries'
import { saveWithFiles } from '@/lib/saveWithFiles'

function leavesDoc(current: Place, next: Place): boolean {
  return current.pathname !== next.pathname
}

function EditingSession({
  path,
  links,
  local,
  addsMedia,
  source,
  draft,
  files,
  footer,
  pageRef,
}: {
  path: string
  links: LinkData
  local: boolean
  addsMedia: boolean
  source: DocSource
  draft?: Draft
  files?: DraftFile[]
  footer?: ReactNode
  pageRef: RefObject<HTMLElement | null>
}) {
  const router = useRouter()
  const board = useBoardApi()
  const { session, snapshot, keepsDraft, discard, escape, confirmation, saveLocal, copyMine } =
    useEditingSession({
      path,
      noun: 'doc',
      local,
      source,
      draft,
      files,
      save: (content, version, added) =>
        saveWithFiles(board.addMedia, added, (media) =>
          board.saveDoc({ path, version, content, media }),
        ),
      loadSource: () => board.docSource(path),
      missingMedia: (text, base) => missingMedia(text, base, `${links.docsRoot}/${path}`, links),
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
        onUseLatest={() => session.useLatest()}
      />
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-6">
        <LiveMarkdownEditor
          text={snapshot.text}
          revision={snapshot.revision}
          readOnly={snapshot.conflict !== undefined}
          docPath={`${links.docsRoot}/${path}`}
          links={links}
          files={snapshot.files}
          addFile={addsMedia ? (name, blob) => session.addFile(name, blob) : undefined}
          onChange={(text) => session.edit(text)}
          onBlur={saveLocal}
          onEscape={escape}
          onOpenLink={(href) =>
            openLink(board.path, href, (to) => void router.navigate({ href: to }))
          }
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
  addsMedia,
  fallback,
  footer,
  pageRef,
}: {
  path: string
  links: LinkData
  local: boolean
  addsMedia: boolean
  fallback: ReactNode
  footer?: ReactNode
  pageRef: RefObject<HTMLElement | null>
}) {
  const board = useBoardApi()
  const load = useCallback(() => board.docSource(path), [board, path])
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
      addsMedia={addsMedia}
      source={loaded.source}
      draft={loaded.draft}
      files={loaded.files}
      footer={footer}
      pageRef={pageRef}
    />
  )
}
