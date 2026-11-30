import { EditorContent, useEditor } from '@tiptap/react'
import { useMemo } from 'react'
import { splitFrontMatter } from './frontMatter'
import { createWysiwygExtensions, serializeWysiwyg } from './wysiwyg'

export default function WysiwygEditor({
  docPath,
  source,
  onChange,
}: {
  docPath: string
  source: string
  onChange: (markdown: string) => void
}) {
  const { head, body } = useMemo(() => splitFrontMatter(source), [source])
  const extensions = useMemo(() => createWysiwygExtensions({ docPath, mermaid: true }), [docPath])
  const editor = useEditor(
    {
      extensions,
      content: body,
      contentType: 'markdown',
      onCreate: ({ editor: created }) => onChange(serializeWysiwyg(created, head)),
      onUpdate: ({ editor: updated }) => onChange(serializeWysiwyg(updated, head)),
    },
    [body, head, extensions],
  )

  return (
    <div className="h-full overflow-y-auto">
      <EditorContent
        editor={editor}
        className="prose prose-sm mx-auto max-w-3xl p-6 dark:prose-invert prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:font-normal prose-code:before:content-none prose-code:after:content-none prose-pre:bg-muted prose-pre:text-foreground [&_.ProseMirror]:outline-none [&_td]:border [&_td]:border-border [&_th]:border [&_th]:border-border"
      />
    </div>
  )
}
