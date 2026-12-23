import { ChevronsRightLeft, CircleHelp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { StatusIcon } from '@/components/atoms/StatusIcon'
import { TaskCard } from '@/components/molecules/TaskCard'
import { Button } from '@/components/ui/button'
import type { Card, Column as ColumnData } from '@/lib/api'
import { columnStatus } from '@/lib/moves'
import { cn } from '@/lib/utils'

const pageSize = 25

export function Column({
  column,
  cards,
  saving,
  dropAllowed,
  isDraggable,
  onDragStart,
  onDragEnd,
  onDrop,
  collapsed,
  onToggleCollapse,
}: {
  column: ColumnData
  cards: Card[]
  saving: Set<string>
  dropAllowed: boolean
  isDraggable: (card: Card) => boolean
  onDragStart: (card: Card) => void
  onDragEnd: () => void
  onDrop: () => void
  collapsed: boolean
  onToggleCollapse: () => void
}) {
  const [limit, setLimit] = useState(pageSize)
  const [over, setOver] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const status = columnStatus(column)
  const hasMore = cards.length > limit

  useEffect(() => {
    const root = scrollRef.current
    const sentinel = sentinelRef.current

    if (!root || !sentinel) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLimit((l) => l + pageSize)
        }
      },
      { root, rootMargin: '200px' },
    )
    observer.observe(sentinel)

    return () => observer.disconnect()
  }, [hasMore, limit])

  if (collapsed) {
    return (
      <Hint label={`Expand ${column.name}`}>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex w-10 shrink-0 snap-start flex-col items-center gap-3 rounded-xl bg-muted/50 py-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted dark:bg-muted/30"
        >
          <StatusIcon status={status} />
          <span className="text-muted-foreground tabular-nums">{cards.length}</span>
          <span className="[writing-mode:vertical-rl]">{column.name}</span>
        </button>
      </Hint>
    )
  }

  const visible = cards.slice(0, limit)

  return (
    <section
      onDragOver={(e) => {
        if (!dropAllowed) {
          return
        }

        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOver(false)
        }
      }}
      onDrop={(e) => {
        if (!dropAllowed) {
          return
        }

        e.preventDefault()
        setOver(false)
        onDrop()
      }}
      className={cn(
        'group/column flex w-[85vw] shrink-0 snap-start flex-col rounded-xl bg-muted/50 sm:w-76 dark:bg-muted/30',
        over && 'ring-2 ring-primary/40',
      )}
    >
      <header className="flex h-10 items-center gap-2 px-3 text-[0.8125rem] font-medium">
        <StatusIcon status={status} />
        <span>{column.name}</span>
        <span className="text-muted-foreground tabular-nums">{cards.length}</span>
        {column.unknown && (
          <Hint label="No stage in stages.md lists this status, so it gets its own column">
            <CircleHelp className="size-3.5 text-amber-600" />
          </Hint>
        )}
        <Hint label="Collapse column">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Collapse ${column.name}`}
            onClick={onToggleCollapse}
            className="ml-auto size-6 text-muted-foreground opacity-0 transition-opacity group-hover/column:opacity-100 focus-visible:opacity-100"
          >
            <ChevronsRightLeft className="size-3.5" />
          </Button>
        </Hint>
      </header>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5"
      >
        {cards.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground/80">No tasks</p>
        ) : (
          visible.map((c) => (
            <TaskCard
              key={c.id}
              card={c}
              column={column}
              saving={saving.has(c.id)}
              draggable={isDraggable(c)}
              onDragStart={() => onDragStart(c)}
              onDragEnd={onDragEnd}
            />
          ))
        )}
        {hasMore && <div ref={sentinelRef} aria-hidden className="h-px shrink-0" />}
      </div>
    </section>
  )
}
