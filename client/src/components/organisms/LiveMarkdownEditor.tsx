import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef } from 'react'
import { hiddenActivity, sessionText } from '@/lib/editor/activitySection'
import { livePreview } from '@/lib/editor/livePreview'
import { changeBetween, markdownSource } from '@/lib/editor/markdownSource'
import type { LinkData } from '@/lib/markdown'

const lockedExtensions = [EditorState.readOnly.of(true), EditorView.editable.of(false)]

export function LiveMarkdownEditor({
  text,
  revision,
  readOnly,
  docPath,
  links,
  onChange,
  onBlur,
  onEscape,
  onOpenLink,
  hideActivity = false,
}: {
  text: string
  revision: number
  readOnly: boolean
  docPath: string
  links: LinkData
  onChange: (text: string) => void
  onBlur: () => void
  onEscape: () => void
  onOpenLink: (href: string) => void
  hideActivity?: boolean
}) {
  const parentRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView>(null)
  const lockRef = useRef(new Compartment())
  const latest = useRef({ text, readOnly, links, onChange, onBlur, onEscape, onOpenLink })

  useEffect(() => {
    latest.current = { text, readOnly, links, onChange, onBlur, onEscape, onOpenLink }
  })

  useEffect(() => {
    const parent = parentRef.current

    if (!parent) {
      return
    }

    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: latest.current.text,
        extensions: [
          ...markdownSource(latest.current.text),
          livePreview({
            docPath,
            links: () => latest.current.links,
            openLink: (href) => latest.current.onOpenLink(href),
            followOnClick: () => latest.current.readOnly,
          }),
          hideActivity ? hiddenActivity : [],
          lockRef.current.of(latest.current.readOnly ? lockedExtensions : []),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              latest.current.onChange(update.state.sliceDoc())
            }
          }),
          EditorView.domEventHandlers({
            blur: () => {
              latest.current.onBlur()

              return false
            },
            keydown: (event) => {
              if (event.key === 'Escape') {
                latest.current.onEscape()

                return true
              }

              return false
            },
          }),
        ],
      }),
    })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [docPath, hideActivity])

  useEffect(() => {
    const view = viewRef.current

    if (!view || view.state.sliceDoc() === latest.current.text) {
      return
    }

    // compared as CodeMirror counts them: a CRLF line break is one position, not two
    const next = view.state.toText(latest.current.text)
    const { from, to, insert } = changeBetween(view.state.doc.toString(), next.toString())
    view.dispatch({
      changes: { from, to, insert: next.slice(from, from + insert.length) },
      annotations: hideActivity ? [sessionText.of(true), Transaction.addToHistory.of(false)] : [],
    })
  }, [revision, hideActivity])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: lockRef.current.reconfigure(readOnly ? lockedExtensions : []),
    })
  }, [readOnly])

  return <div ref={parentRef} data-testid="live-markdown-editor" />
}
