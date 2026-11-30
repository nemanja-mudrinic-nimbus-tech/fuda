import { EditorState, type Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef } from 'react'

export function CodeMirrorHost({
  value,
  extensions,
  onChange,
  autoFocus,
  anchor,
  onEscape,
}: {
  value: string
  extensions: Extension[]
  onChange: (value: string) => void
  autoFocus?: boolean
  anchor?: number
  onEscape?: () => void
}) {
  const parentRef = useRef<HTMLDivElement>(null)
  const onChangeRef = useRef(onChange)
  const onEscapeRef = useRef(onEscape)

  useEffect(() => {
    onChangeRef.current = onChange
    onEscapeRef.current = onEscape
  })

  useEffect(() => {
    const parent = parentRef.current

    if (!parent) {
      return
    }

    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: value,
        selection: anchor === undefined ? undefined : { anchor },
        extensions: [
          ...extensions,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.sliceDoc())
            }
          }),
          EditorView.domEventHandlers({
            keydown: (event) => {
              if (event.key === 'Escape' && onEscapeRef.current) {
                onEscapeRef.current()

                return true
              }

              return false
            },
          }),
        ],
      }),
    })

    if (autoFocus) {
      view.focus()
      view.dispatch({
        effects: EditorView.scrollIntoView(view.state.selection.main, { y: 'center' }),
      })
    }

    return () => view.destroy()
  }, [value, extensions, anchor, autoFocus])

  return <div ref={parentRef} className="h-full min-h-0 overflow-hidden" />
}
