import { useMemo } from 'react'
import { CodeMirrorHost } from './CodeMirrorHost'
import { livePreview } from './livePreview'
import { markdownSource } from './sourceExtensions'

export default function LivePreviewEditor({
  docPath,
  source,
  onChange,
}: {
  docPath: string
  source: string
  onChange: (markdown: string) => void
}) {
  const extensions = useMemo(
    () => [...markdownSource(source), livePreview(docPath)],
    [source, docPath],
  )

  return <CodeMirrorHost value={source} extensions={extensions} onChange={onChange} />
}
