import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useRouterState, useSearch, type RegisteredRouter } from '@tanstack/react-router'
import { ChevronLeft, Copy, Link2, Loader2Icon } from 'lucide-react'
import { StatusIcon } from '@/components/atoms/StatusIcon'
import { ActivityTimeline } from '@/components/molecules/ActivityTimeline'
import { CopyButton } from '@/components/molecules/CopyButton'
import { RichContent } from '@/components/molecules/RichContent'
import type { TaskEditorHandle } from '@/components/organisms/TaskEditor'
import { TaskMetadata } from '@/components/organisms/TaskMetadata'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useOpenTask } from '@/hooks/useTaskLinks'
import type { BoardData } from '@/lib/api'
import { useBoardPath } from '@/lib/boardPath'
import { fudaLink } from '@/lib/fudaLinks'
import { cardStatus } from '@/lib/moves'
import { useBoard, useLinks, useTask } from '@/lib/queries'
import { PanelLinksContext } from '@/lib/panelLinks'

const TaskEditor = lazy(() => import('@/components/organisms/TaskEditor'))

const scrollByEntry = new Map<string, number>()

// Read the key at restore time: a filter toggle replaces the entry (new key) and must not rescroll.
function savedScroll(router: RegisteredRouter) {
  return scrollByEntry.get(router.state.location.state.__TSR_key ?? '')
}

function EditorLoading() {
  return (
    <Loader2Icon aria-label="Loading task" className="mx-auto animate-spin text-muted-foreground" />
  )
}

export function TaskPanel() {
  const { data: board, dataUpdatedAt } = useBoard()

  return board ? <LoadedTaskPanel board={board} boardUpdatedAt={dataUpdatedAt} /> : null
}

function LoadedTaskPanel({ board, boardUpdatedAt }: { board: BoardData; boardUpdatedAt: number }) {
  const search = useSearch({ strict: false })
  const openTask = useOpenTask()
  const boardPath = useBoardPath()
  const router = useRouter()
  const historyState = useRouterState({ select: (s) => s.location.state })
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<TaskEditorHandle>(null)
  const [unsavedTask, setUnsavedTask] = useState<string>()
  const { data: task, isError, dataUpdatedAt: taskUpdatedAt } = useTask(search.task)
  const links = useLinks()
  const taskIds = useMemo(() => board.cards.map((c) => c.id), [board])
  const card = board.cards.find((c) => c.id === search.task)
  const link = task && fudaLink(boardPath, { task: task.id })
  const taskId = search.task
  const shownStatus = card ? cardStatus(card, board.columns) : (task?.status ?? '')

  useEffect(() => {
    if (panelRef.current && task?.id === search.task) {
      panelRef.current.scrollTop = savedScroll(router) ?? 0
    }
  }, [router, task?.id, search.task])

  const restoreEditorScroll = useCallback(() => {
    const top = savedScroll(router)

    if (panelRef.current && top) {
      panelRef.current.scrollTop = top
    }
  }, [router])

  // A Task archived while its text is unsaved keeps the editor, so the text can still be copied.
  const editable = !board.readOnly && !!task && (!task.archived || unsavedTask === task.id)
  const readView = task && (
    <RichContent
      markdown={task.markdown}
      docPath={task.path}
      links={links}
      taskIds={taskIds}
      selfId={task.id}
      lead="Done when"
      dropTitle
    />
  )

  const panelLinks = {
    state: { fromPanelLink: true } as const,
    beforeFollow: () => {
      if (historyState.__TSR_key && panelRef.current) {
        scrollByEntry.set(historyState.__TSR_key, panelRef.current.scrollTop)
      }
    },
  }

  return (
    <PanelLinksContext value={panelLinks}>
      <Sheet open={!!search.task} onOpenChange={(open) => !open && openTask(undefined)}>
        <SheetContent
          ref={panelRef}
          // the first button would take the focus, and with it show its tooltip on every opening
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            panelRef.current?.focus()
          }}
          onEscapeKeyDown={(e) => {
            if (editorRef.current?.escape()) {
              e.preventDefault()
            }
          }}
          className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
        >
          <SheetHeader className="border-b">
            <SheetDescription className="flex items-center gap-2 font-mono text-xs">
              {historyState.fromPanelLink && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="-my-1.5 -ml-2 -mr-1.5"
                  aria-label="Back"
                  onClick={() => router.history.back()}
                >
                  <ChevronLeft />
                </Button>
              )}
              {search.task}
              {taskId && (
                <CopyButton
                  key={`id:${taskId}`}
                  text={() => taskId}
                  label="Copy task ID"
                  icon={Copy}
                />
              )}
              {link && (
                <CopyButton key={`link:${task.id}`} text={link} label="Copy link" icon={Link2} />
              )}
              {task && (
                <span className="inline-flex items-center gap-1 font-sans">
                  <StatusIcon status={shownStatus} className="size-3" />
                  {shownStatus}
                </span>
              )}
            </SheetDescription>
            <SheetTitle className="text-2xl leading-snug">
              {task?.title ?? (isError ? 'Task not found' : 'Loading…')}
            </SheetTitle>
            {task && (
              <p title={task.path} className="truncate font-mono text-2xs text-muted-foreground">
                {task.path}
              </p>
            )}
          </SheetHeader>
          {task && (
            <div className="@container px-4">
              <div ref={bodyRef} className="flex flex-col gap-5 pt-4 @2xl:flex-row-reverse">
                <TaskMetadata task={task} prLink={board.prLink} />
                {/* the bottom space is content, not padding, so the Save bar can reach the panel's edge */}
                <div className="min-w-0 flex-1 space-y-5 after:block after:h-4">
                  {editable && links ? (
                    <Suspense fallback={<EditorLoading />}>
                      <TaskEditor
                        key={task.id}
                        ref={editorRef}
                        task={task}
                        links={links}
                        local={board.origin.host === 'local'}
                        addsMedia={board.addsMedia}
                        panelRef={panelRef}
                        bodyRef={bodyRef}
                        loading={<EditorLoading />}
                        fallback={readView}
                        onReady={restoreEditorScroll}
                        onUnsaved={setUnsavedTask}
                      />
                    </Suspense>
                  ) : (
                    readView
                  )}
                  <ActivityTimeline
                    entries={task.activities}
                    now={Math.max(boardUpdatedAt, taskUpdatedAt)}
                  />
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </PanelLinksContext>
  )
}
