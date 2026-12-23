import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter, useRouterState, type RegisteredRouter } from '@tanstack/react-router'
import { Ban, Check, ChevronLeft, Copy, GitPullRequest, Loader2Icon } from 'lucide-react'
import { LabelChip } from '@/components/atoms/LabelChip'
import { PersonChip } from '@/components/atoms/PersonChip'
import { StatusIcon } from '@/components/atoms/StatusIcon'
import { TaskLink } from '@/components/atoms/TaskLink'
import { ActivityTimeline } from '@/components/molecules/ActivityTimeline'
import { OwnerPicker } from '@/components/molecules/OwnerPicker'
import { StagePicker } from '@/components/molecules/StagePicker'
import { RichContent } from '@/components/molecules/RichContent'
import type { TaskEditorHandle } from '@/components/organisms/TaskEditor'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import { listOf } from '@/lib/filters'
import { cardStatus, moveTargets } from '@/lib/moves'
import {
  useAssign,
  useBoard,
  useLinks,
  useMove,
  usePendingAssigns,
  usePendingMoves,
  useTask,
} from '@/lib/queries'
import { prHref } from '@/lib/api'
import { PanelLinksContext } from '@/lib/panelLinks'

const TaskEditor = lazy(() => import('@/components/organisms/TaskEditor'))

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="pt-0.5 text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-1.5 text-[0.8125rem] [overflow-wrap:anywhere]">
        {children}
      </dd>
    </>
  )
}

function blockedNote(text: string, ids: string[]): boolean {
  return ids.reduce((rest, id) => rest.replaceAll(id, ''), text).replace(/[\s,;]/g, '') !== ''
}

function CopyIdButton({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) {
      return
    }

    const timer = setTimeout(() => setCopied(false), 1500)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <button
      type="button"
      aria-label="Copy task ID"
      className="inline-flex items-center gap-1 rounded px-1 font-sans text-muted-foreground hover:text-foreground"
      onClick={() => void navigator.clipboard.writeText(id).then(() => setCopied(true))}
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {copied && 'Copied'}
    </button>
  )
}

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

function Ids({ ids }: { ids: string[] }) {
  return ids.map((id) => <TaskLink key={id} id={id} />)
}

export function TaskSheet({ taskIds, prLink }: { taskIds: string[]; prLink?: string }) {
  const { search, toggle, openTask } = useBoardSearch()
  const router = useRouter()
  const historyState = useRouterState({ select: (s) => s.location.state })
  const panelRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<TaskEditorHandle>(null)
  const [unsavedTask, setUnsavedTask] = useState<string>()
  const { data: task, isError, dataUpdatedAt: taskUpdatedAt } = useTask(search.task)
  const { data: board, dataUpdatedAt: boardUpdatedAt } = useBoard()
  const links = useLinks()
  const assign = useAssign()
  const move = useMove()
  const movePending = usePendingMoves().some((m) => m.cardId === search.task)
  const pending = usePendingAssigns().find((a) => a.cardId === search.task)
  const labels = listOf(search.label)
  useLeaveWarning(!!pending)
  const owners = pending?.owners ?? task?.owners ?? []
  const card = board?.cards.find((c) => c.id === search.task)
  const shownStatus = card ? cardStatus(card, board?.columns ?? []) : (task?.status ?? '')
  const targets = card
    ? moveTargets(card, board?.columns ?? [], movePending, board?.readOnly ?? true)
    : []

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
  const editable =
    board?.readOnly === false && !!task && (!task.archived || unsavedTask === task.id)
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
              {search.task && <CopyIdButton id={search.task} />}
              {task && (
                <span className="inline-flex items-center gap-1 font-sans">
                  <StatusIcon status={shownStatus} className="size-3" />
                  {shownStatus}
                </span>
              )}
            </SheetDescription>
            <SheetTitle className="text-lg leading-snug">
              {task?.title ?? (isError ? 'Task not found' : 'Loading…')}
            </SheetTitle>
            {task && (
              <p
                title={task.path}
                className="truncate font-mono text-[0.6875rem] text-muted-foreground"
              >
                {task.path}
              </p>
            )}
          </SheetHeader>
          {task && (
            // the bottom space is content, not padding, so the Save bar can reach the panel's edge
            <div className="space-y-5 px-4 pt-4 after:block after:h-4">
              <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2">
                {card && (
                  <Field label="Stage">
                    {board?.columns.find((c) => c.id === card.column)?.name ?? card.status}
                    <StagePicker
                      targets={targets}
                      saving={movePending}
                      onMove={(column) => move.mutate({ card, column: column.id })}
                    />
                  </Field>
                )}
                <Field label="Owner">
                  {owners.map((o) => (
                    <PersonChip key={o} id={o} onClick={() => toggle('owner', o)} />
                  ))}
                  <OwnerPicker
                    people={board?.facets.people ?? []}
                    owners={owners}
                    me={board?.me?.personId}
                    saving={!!pending}
                    readOnly={(board?.readOnly ?? true) || task.archived}
                    onChange={(next) => assign.mutate({ card: task, owners: next })}
                  />
                </Field>
                {task.testers.length > 0 && (
                  <Field label="Tester">
                    {task.testers.map((o) => (
                      <PersonChip key={o} id={o} onClick={() => toggle('tester', o)} />
                    ))}
                  </Field>
                )}
                {task.labels.length > 0 && (
                  <Field label="Labels">
                    {task.labels.map((l) => (
                      <LabelChip
                        key={l}
                        label={l}
                        active={labels.includes(l)}
                        onClick={() => toggle('label', l)}
                      />
                    ))}
                  </Field>
                )}
                {task.blockedBy && (
                  <Field label="Blocked by">
                    <Ban className="size-3.5 text-amber-700" />
                    <Ids ids={task.blockedByIds} />
                    {blockedNote(task.blockedBy, task.blockedByIds) && (
                      <span className="text-xs text-muted-foreground">{task.blockedBy}</span>
                    )}
                  </Field>
                )}
                {task.blocks.length > 0 && (
                  <Field label="Blocks">
                    <Ids ids={task.blocks} />
                  </Field>
                )}
                {(task.prs.length > 0 || task.prRef || task.openPrs.length > 0) && (
                  <Field label="PR">
                    {task.openPrs.map((pr) => (
                      <a
                        key={pr.url}
                        href={pr.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        <GitPullRequest className="size-3.5" />#{pr.number}
                        <span className="text-violet-700">open</span>
                      </a>
                    ))}
                    {task.prs
                      .filter((n) => !task.openPrs.some((pr) => pr.number === n))
                      .map((n) => (
                        <a
                          key={n}
                          href={prHref(prLink, n)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          <GitPullRequest className="size-3.5" />#{n}
                        </a>
                      ))}
                    {task.prRef && <span className="font-mono text-xs">{task.prRef}</span>}
                  </Field>
                )}
                {task.added && <Field label="Added">{task.added}</Field>}
                {task.claimed && <Field label="Claimed">{task.claimed}</Field>}
                {task.done && <Field label="Done">{task.done}</Field>}
                {task.custom.map((f) => (
                  <Field key={f.key} label={f.key}>
                    <span className="text-muted-foreground">{f.value || '—'}</span>
                  </Field>
                ))}
                {task.referencedBy.length > 0 && (
                  <Field label="Referenced by">
                    <Ids ids={task.referencedBy} />
                  </Field>
                )}
              </dl>
              {editable && links ? (
                <Suspense fallback={<EditorLoading />}>
                  <TaskEditor
                    key={task.id}
                    ref={editorRef}
                    task={task}
                    links={links}
                    local={board.origin.host === 'local'}
                    panelRef={panelRef}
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
          )}
        </SheetContent>
      </Sheet>
    </PanelLinksContext>
  )
}
