import { useQuery } from '@tanstack/react-query'
import { Loader2Icon } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { docSourceQuery, useBoard, useDoc } from '@/lib/queries'
import { type EditorStyle, editorStyles } from './editorStyles'
import { formatDiff, lineDiff } from './lineDiff'

const labels: Record<EditorStyle, string> = {
  wysiwyg: 'WYSIWYG (TipTap)',
  live: 'Live preview (CodeMirror 6)',
  source: 'Click to source',
}

const WysiwygEditor = lazy(() => import('./WysiwygEditor'))
const LivePreviewEditor = lazy(() => import('./LivePreviewEditor'))
const ClickToSourceEditor = lazy(() => import('./ClickToSourceEditor'))

export default function InlineEditingPrototype({
  path,
  style,
}: {
  path: string
  style: EditorStyle
}) {
  const { data: source, error } = useQuery(docSourceQuery(path))
  const { data: doc } = useDoc(path)
  const { data: board } = useBoard()
  const [current, setCurrent] = useState<string | null>(null)
  const [opened, setOpened] = useState<string | null>(null)

  if (error) {
    return <p className="p-6 text-sm text-destructive">{error.message}</p>
  }

  if (!source || !doc) {
    return <Loader2Icon aria-label="Loading doc" className="mx-auto mt-16 animate-spin" />
  }

  const original = source.content
  const written = current ?? original
  const onOpen = style === 'wysiwyg' ? opened : original
  const openDiff = onOpen === null ? [] : lineDiff(original, onOpen)
  const editDiff = lineDiff(original, written)

  const handleChange = (markdown: string) => {
    setCurrent(markdown)
    setOpened((previous) => previous ?? markdown)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-xs">
        <p className="font-mono text-muted-foreground">docs/{path}</p>
        <nav className="flex gap-2">
          {editorStyles.map((candidate) => (
            <a
              key={candidate}
              href={`?editor=${candidate}`}
              className={candidate === style ? 'font-semibold underline' : 'text-muted-foreground'}
            >
              {labels[candidate]}
            </a>
          ))}
        </nav>
        <p>
          Round trip on open:{' '}
          <strong className={openDiff.length === 0 ? 'text-green-600' : 'text-destructive'}>
            {onOpen === null
              ? '…'
              : openDiff.length === 0
                ? 'identical'
                : `${openDiff.length} changed lines`}
          </strong>
        </p>
        <p>
          Changed lines vs file: <strong>{editDiff.length}</strong>
        </p>
        {editDiff.length > 0 && (
          <details className="w-full">
            <summary className="cursor-pointer text-muted-foreground">Diff vs the file</summary>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted p-2">
              {formatDiff(editDiff, 80)}
            </pre>
          </details>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <Suspense fallback={<Loader2Icon className="mx-auto mt-16 animate-spin" />}>
          {style === 'wysiwyg' && (
            <WysiwygEditor docPath={path} source={original} onChange={handleChange} />
          )}
          {style === 'live' && (
            <LivePreviewEditor docPath={path} source={original} onChange={handleChange} />
          )}
          {style === 'source' && (
            <ClickToSourceEditor
              source={original}
              html={doc.html}
              taskIds={board?.cards.map((card) => card.id) ?? []}
              onChange={handleChange}
            />
          )}
        </Suspense>
      </div>
    </div>
  )
}
