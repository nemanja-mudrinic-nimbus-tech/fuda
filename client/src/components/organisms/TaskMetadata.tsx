import { useMatch } from '@tanstack/react-router'
import { Ban, GitPullRequest } from 'lucide-react'
import type { ReactNode } from 'react'
import { LabelPill } from '@/components/atoms/LabelPill'
import { PeopleList } from '@/components/atoms/Person'
import { StatusIcon } from '@/components/atoms/StatusIcon'
import { TaskPill } from '@/components/atoms/TaskPill'
import { ValueLine } from '@/components/atoms/Value'
import { OwnerPicker } from '@/components/molecules/OwnerPicker'
import { StagePicker } from '@/components/molecules/StagePicker'
import { Badge } from '@/components/ui/badge'
import { useBoardSearch } from '@/hooks/useBoardSearch'
import { prHref, type TaskDetail } from '@/lib/api'
import { listOf } from '@/lib/filters'
import { cardStatus, stageChoices } from '@/lib/moves'
import { useAssign, useBoard, useMove, usePendingAssigns, usePendingMoves } from '@/lib/queries'

function Group({ children }: { children: ReactNode }) {
  return <dl className="min-w-0 space-y-2">{children}</dl>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs leading-4 text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  )
}

function blockedNote(text: string, ids: string[]): boolean {
  return ids.reduce((rest, id) => rest.replaceAll(id, ''), text).replace(/[\s,;]/g, '') !== ''
}

function TaskIds({ ids }: { ids: string[] }) {
  return ids.map((id) => (
    <ValueLine key={id}>
      <TaskPill id={id} />
    </ValueLine>
  ))
}

function PullRequestPill({
  href,
  number,
  open,
}: {
  href?: string
  number: number
  open?: boolean
}) {
  const content = (
    <>
      <GitPullRequest className={open ? 'text-violet-500 dark:text-violet-400' : undefined} />#
      {number}
      {open && <span className="text-violet-700 dark:text-violet-400">open</span>}
    </>
  )

  return (
    <ValueLine>
      {href ? (
        <Badge asChild interactive>
          <a href={href} target="_blank" rel="noreferrer">
            {content}
          </a>
        </Badge>
      ) : (
        <Badge>{content}</Badge>
      )}
    </ValueLine>
  )
}

function PullRequests({ task, prLink }: { task: TaskDetail; prLink?: string }) {
  return (
    <>
      {/* by URL: two code repositories can each have a PR with the same number */}
      {task.openPrs.map((pr) => (
        <PullRequestPill key={pr.url} href={pr.url} number={pr.number} open />
      ))}
      {task.prs
        .filter((n) => !task.openPrs.some((pr) => pr.number === n))
        .map((n) => (
          <PullRequestPill key={n} href={prHref(prLink, n)} number={n} />
        ))}
      {task.prRef && (
        <ValueLine>
          <span className="font-mono">{task.prRef}</span>
        </ValueLine>
      )}
    </>
  )
}

function FilterLabelPill({ label }: { label: string }) {
  const { search, toggle } = useBoardSearch()

  return (
    <LabelPill
      label={label}
      active={listOf(search.label).includes(label)}
      onClick={() => toggle('label', label)}
    />
  )
}

export function TaskMetadata({ task, prLink }: { task: TaskDetail; prLink?: string }) {
  const onBoard = useMatch({ from: '/', shouldThrow: false }) !== undefined
  const { data: board } = useBoard()
  const assign = useAssign()
  const move = useMove()
  const movePending = usePendingMoves().some((m) => m.cardId === task.id)
  const pending = usePendingAssigns().find((a) => a.cardId === task.id)
  const columns = board?.columns ?? []
  const readOnly = board?.readOnly ?? true
  const card = board?.cards.find((c) => c.id === task.id)
  const hasPrs = task.prs.length > 0 || !!task.prRef || task.openPrs.length > 0
  const hasLinks =
    !!task.blockedBy ||
    task.blocks.length > 0 ||
    hasPrs ||
    task.referencedBy.length > 0 ||
    task.custom.length > 0

  return (
    // a box above the text in a narrow panel, a column beside it in a wide one
    <div className="grid grid-cols-2 items-start gap-x-6 gap-y-3 rounded-lg border p-3 text-xs @2xl:mb-4 @2xl:w-48 @2xl:shrink-0 @2xl:grid-cols-1 @2xl:self-start @2xl:rounded-none @2xl:border-0 @2xl:border-l @2xl:py-0 @2xl:pr-0 @2xl:pl-4 @2xl:[&>dl+dl]:border-t @2xl:[&>dl+dl]:pt-3">
      <Group>
        {card && (
          <Field label="Stage">
            <StagePicker
              key={task.id}
              current={card.column}
              choices={stageChoices(card, columns, movePending, readOnly)}
              saving={movePending}
              onMove={(column) => move.mutate({ card, column: column.id })}
            >
              <StatusIcon status={cardStatus(card, columns)} className="size-3.5" />
              {columns.find((c) => c.id === card.column)?.name ?? card.status}
            </StagePicker>
          </Field>
        )}
        <Field label="Owner">
          <OwnerPicker
            // a list left open for another Task saves to that Task
            key={task.id}
            people={board?.facets.people ?? []}
            owners={pending?.owners ?? task.owners}
            me={board?.me?.personId}
            saving={!!pending}
            readOnly={readOnly || task.archived}
            onChange={(owners, seen) =>
              assign.mutateAsync({ card: { id: task.id, owners: seen }, owners })
            }
          />
        </Field>
        {task.testers.length > 0 && (
          <Field label="Tester">
            <PeopleList ids={task.testers} />
          </Field>
        )}
      </Group>
      {task.labels.length > 0 && (
        <Group>
          <Field label="Labels">
            {task.labels.map((l) => (
              <ValueLine key={l}>
                {onBoard ? <FilterLabelPill label={l} /> : <LabelPill label={l} />}
              </ValueLine>
            ))}
          </Field>
        </Group>
      )}
      {hasLinks && (
        <Group>
          {task.blockedBy && (
            <Field label="Blocked by">
              <ValueLine>
                <Ban className="size-3.5 shrink-0 text-amber-700 dark:text-amber-500" />
              </ValueLine>
              <TaskIds ids={task.blockedByIds} />
              {blockedNote(task.blockedBy, task.blockedByIds) && (
                <ValueLine>
                  <span className="text-muted-foreground">{task.blockedBy}</span>
                </ValueLine>
              )}
            </Field>
          )}
          {task.blocks.length > 0 && (
            <Field label="Blocks">
              <TaskIds ids={task.blocks} />
            </Field>
          )}
          {hasPrs && (
            <Field label="PR">
              <PullRequests task={task} prLink={prLink} />
            </Field>
          )}
          {task.referencedBy.length > 0 && (
            <Field label="Referenced by">
              <TaskIds ids={task.referencedBy} />
            </Field>
          )}
          {task.custom.map((f) => (
            <Field key={f.key} label={f.key}>
              <ValueLine>{f.value || '—'}</ValueLine>
            </Field>
          ))}
        </Group>
      )}
      {(task.added || task.claimed || task.done) && (
        <Group>
          {task.added && (
            <Field label="Added">
              <ValueLine>{task.added}</ValueLine>
            </Field>
          )}
          {task.claimed && (
            <Field label="Claimed">
              <ValueLine>{task.claimed}</ValueLine>
            </Field>
          )}
          {task.done && (
            <Field label="Done">
              <ValueLine>{task.done}</ValueLine>
            </Field>
          )}
        </Group>
      )}
    </div>
  )
}
