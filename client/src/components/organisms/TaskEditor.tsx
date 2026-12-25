import { useRouter } from '@tanstack/react-router'
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { ConfirmDialog } from '@/components/molecules/ConfirmDialog'
import { SaveAlerts } from '@/components/molecules/SaveAlerts'
import { SaveControls } from '@/components/molecules/SaveControls'
import { LiveMarkdownEditor } from '@/components/organisms/LiveMarkdownEditor'
import { useEditingSession, useLoadedSource } from '@/hooks/useEditingSession'
import { useFollowTask } from '@/hooks/useTaskLinks'
import type { Place } from '@/hooks/useUnsavedQuestions'
import type { DocSource, TaskDetail } from '@/lib/api'
import { openLink, taskOf } from '@/lib/boardPath'
import type { Draft, DraftFile } from '@/lib/drafts'
import { pinSaveBar } from '@/lib/editor/saveBar'
import { type LinkData, missingMedia } from '@/lib/markdown'
import { saveWithFiles } from '@/lib/saveWithFiles'
import { useBoardApi } from '@/lib/queries'

export type TaskEditorHandle = { escape: () => boolean }

type Props = {
  ref?: Ref<TaskEditorHandle>
  task: TaskDetail
  links: LinkData
  local: boolean
  // false on a Board that cannot take Media files
  addsMedia: boolean
  panelRef: RefObject<HTMLElement | null>
  bodyRef: RefObject<HTMLElement | null>
  onReady: () => void
  onUnsaved: (taskId: string | undefined) => void
}

function leavesTask(current: Place, next: Place): boolean {
  return (
    current.pathname !== next.pathname ||
    (current.search as { task?: string }).task !== (next.search as { task?: string }).task
  )
}

function EditingSession({
  ref,
  task,
  links,
  local,
  addsMedia,
  panelRef,
  bodyRef,
  source,
  draft,
  files,
  onReady,
  onUnsaved,
}: Props & { source: DocSource; draft?: Draft; files?: DraftFile[] }) {
  const router = useRouter()
  const board = useBoardApi()
  const followTask = useFollowTask()
  const { session, snapshot, keepsDraft, discard, escape, confirmation, saveLocal, copyMine } =
    useEditingSession({
      // the id, not the file path: a Draft survives a move into an epic folder
      path: `task:${task.id}`,
      noun: 'task',
      local,
      source,
      draft,
      files,
      save: (content, version, added) =>
        saveWithFiles(board.addMedia, added, (media) =>
          board.saveTask(task.id, { version, content, media }),
        ),
      loadSource: () => board.taskSource(task.id),
      missingMedia: (text, base) => missingMedia(text, base, task.path, links),
      leaves: leavesTask,
    })
  const [loadedFor] = useState(task)
  const unsaved = snapshot.dirty || snapshot.conflict !== undefined
  const showBar = snapshot.saveState !== 'clean' || snapshot.conflict !== undefined
  const textRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (showBar) {
      return pinSaveBar(panelRef.current!, bodyRef.current!, textRef.current!, barRef.current!)
    }
  }, [showBar, panelRef, bodyRef])

  useEffect(() => {
    if (task === loadedFor) {
      // a stored Draft may be older than the source that was just loaded
      session.follow(source)
    } else {
      void session.refresh()
    }
  }, [session, task, loadedFor, source])

  useEffect(() => onReady(), [onReady])

  useEffect(() => {
    onUnsaved(unsaved ? task.id : undefined)
  }, [unsaved, task.id, onUnsaved])

  useImperativeHandle(ref, () => ({ escape }))

  return (
    <>
      <div ref={textRef} className="[&_.cm-content]:min-h-24!">
        <LiveMarkdownEditor
          hideActivity
          coveredBottom={() => barRef.current?.offsetHeight ?? 0}
          text={snapshot.text}
          revision={snapshot.revision}
          discards={snapshot.discards}
          readOnly={snapshot.conflict !== undefined}
          docPath={task.path}
          links={links}
          files={snapshot.files}
          addFile={
            addsMedia && !task.archived ? (name, blob) => session.addFile(name, blob) : undefined
          }
          onChange={(text) => session.edit(text)}
          onBlur={saveLocal}
          // the panel sees Escape before the editor does
          onEscape={() => {}}
          onOpenLink={(href) => {
            const linked = taskOf(href)

            if (linked) {
              followTask(linked)
            } else if (!href.startsWith('#')) {
              openLink(board.path, href, (to) => void router.navigate({ href: to }))
            }
          }}
        />
      </div>
      {showBar && (
        <div
          ref={barRef}
          // a bottom margin would hold the bar off the panel's edge at the end of the scroll
          className="sticky bottom-0 z-10 -mx-4 mb-0! bg-popover @2xl:mr-0 [&+*]:mt-5"
        >
          <SaveAlerts
            snapshot={snapshot}
            noun="task"
            onCopy={copyMine}
            onUseLatest={() => session.useLatest()}
          />
          <div className="flex h-12 items-center justify-end gap-2 px-4">
            <SaveControls
              snapshot={snapshot}
              keepsDraft={keepsDraft}
              onDiscard={discard}
              onSave={() => void session.save()}
            />
          </div>
        </div>
      )}
      <ConfirmDialog {...confirmation} fallbackFocus={() => panelRef.current} />
    </>
  )
}

export default function TaskEditor({
  loading,
  fallback,
  ...props
}: Props & { loading: ReactNode; fallback: ReactNode }) {
  const { id } = props.task
  const board = useBoardApi()
  const load = useCallback(() => board.taskSource(id), [board, id])
  const loaded = useLoadedSource(`task:${id}`, load, !props.local)

  if (loaded.status === 'unavailable') {
    return fallback
  }

  if (loaded.status === 'loading') {
    return loading
  }

  return (
    <EditingSession {...props} source={loaded.source} draft={loaded.draft} files={loaded.files} />
  )
}
