import { useRouter } from '@tanstack/react-router'
import { Loader2Icon } from 'lucide-react'
import { type ReactNode, useCallback, useRef } from 'react'
import { ConfirmDialog } from '@/components/molecules/ConfirmDialog'
import { DocHeader } from '@/components/molecules/DocHeader'
import { SaveAlerts } from '@/components/molecules/SaveAlerts'
import { SaveControls } from '@/components/molecules/SaveControls'
import { LiveMarkdownEditor } from '@/components/organisms/LiveMarkdownEditor'
import { type Place, useEditingSession, useLoadedSource } from '@/hooks/useEditingSession'
import { api, type DocSource } from '@/lib/api'
import { openLink } from '@/lib/boardPath'
import type { Draft } from '@/lib/drafts'
import type { LinkData } from '@/lib/markdown'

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
}: {
  path: string
  links: LinkData
  local: boolean
  source: DocSource
  draft?: Draft
  footer?: ReactNode
}) {
  const router = useRouter()
  const textRef = useRef<HTMLDivElement>(null)
  const {
    session,
    snapshot,
    keepsDraft,
    unsavedDraft,
    discard,
    confirmation,
    saveLocal,
    copyMine,
  } = useEditingSession({
    path,
    noun: 'doc',
    local,
    source,
    draft,
    save: (content, version) => api.saveDoc({ path, version, content }),
    loadSource: () => api.docSource(path),
    leaves: leavesDoc,
  })

  const escape = () => {
    if (unsavedDraft && !snapshot.conflict && snapshot.saveState !== 'saving') {
      discard()
    }
  }

  return (
    <>
      <DocHeader path={path}>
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
      <div ref={textRef} className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-6">
        <LiveMarkdownEditor
          text={snapshot.text}
          revision={snapshot.revision}
          readOnly={snapshot.conflict !== undefined}
          docPath={`${links.docsRoot}/${path}`}
          links={links}
          onChange={(text) => session.edit(text)}
          onBlur={saveLocal}
          onEscape={escape}
          onOpenLink={(href) => openLink(href, (to) => void router.navigate({ href: to }))}
        />
        {footer}
      </div>
      <ConfirmDialog {...confirmation} fallbackFocus={() => textRef.current?.closest('main')} />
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
  const load = useCallback(() => api.docSource(path), [path])
  const loaded = useLoadedSource(path, load, !local)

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
