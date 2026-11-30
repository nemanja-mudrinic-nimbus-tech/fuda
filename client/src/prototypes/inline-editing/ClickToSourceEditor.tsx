import { useMemo, useRef, useState } from 'react'
import { RichContent } from '@/components/molecules/RichContent'
import { CodeMirrorHost } from './CodeMirrorHost'
import { sourceExtensions } from './sourceExtensions'

function caretText(x: number, y: number): string {
  const position = document.caretPositionFromPoint?.(x, y)

  if (position) {
    return (position.offsetNode.textContent ?? '').slice(
      Math.max(0, position.offset - 12),
      position.offset + 12,
    )
  }

  const range = document.caretRangeFromPoint?.(x, y)

  if (!range) {
    return ''
  }

  return (range.startContainer.textContent ?? '').slice(
    Math.max(0, range.startOffset - 12),
    range.startOffset + 12,
  )
}

export default function ClickToSourceEditor({
  source,
  html,
  taskIds,
  onChange,
}: {
  source: string
  html: string
  taskIds: string[]
  onChange: (markdown: string) => void
}) {
  const [session, setSession] = useState<{ anchor: number; start: string } | null>(null)
  const [edited, setEdited] = useState(false)
  const latest = useRef(source)
  const extensions = useMemo(() => sourceExtensions(source), [source])

  if (!session) {
    return (
      <div
        className="mx-auto max-w-3xl cursor-text p-6"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) {
            return
          }

          const needle = caretText(event.clientX, event.clientY).trim()
          const found = needle ? latest.current.indexOf(needle) : -1
          setSession({
            anchor: found === -1 ? 0 : found + Math.floor(needle.length / 2),
            start: latest.current,
          })
        }}
      >
        {edited && (
          <p className="mb-4 rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            Showing the server render of the saved Doc. The edit is not shown until the server
            renders the new text.
          </p>
        )}
        <RichContent html={html} taskIds={taskIds} />
      </div>
    )
  }

  return (
    <div className="h-full">
      <CodeMirrorHost
        value={session.start}
        extensions={extensions}
        autoFocus
        anchor={session.anchor}
        onChange={(markdown) => {
          latest.current = markdown
          setEdited(markdown !== source)
          onChange(markdown)
        }}
        onEscape={() => setSession(null)}
      />
    </div>
  )
}
