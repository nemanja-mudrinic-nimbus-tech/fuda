import { Compartment, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { EditorMenu, type MenuAt } from '@/components/molecules/EditorMenu'
import { hiddenActivity, loadSessionText } from '@/lib/editor/activitySection'
import { linksChanged, livePreview } from '@/lib/editor/livePreview'
import { forgetHistory, markdownSource, replaceText } from '@/lib/editor/markdownSource'
import { insertMedia, mediaInput } from '@/lib/editor/mediaInput'
import type { AddedFile, LinkData } from '@/lib/markdown'
import { mediaAccept, prepareMedia } from '@/lib/mediaFile'

const lockedExtensions = [EditorState.readOnly.of(true), EditorView.editable.of(false)]

const noFiles: Record<string, AddedFile> = {}

export function LiveMarkdownEditor({
  text,
  revision,
  readOnly,
  docPath,
  links,
  files = noFiles,
  addFile,
  onChange,
  onBlur,
  onEscape,
  onOpenLink,
  hideActivity = false,
  discards = 0,
  coveredBottom,
}: {
  text: string
  revision: number
  readOnly: boolean
  docPath: string
  links: LinkData
  // the added Media files of the Draft, by name
  files?: Record<string, AddedFile>
  // absent where Media files cannot be added
  addFile?: (name: string, blob: Blob) => Promise<void>
  onChange: (text: string) => void
  onBlur: () => void
  onEscape: () => void
  onOpenLink: (href: string) => void
  hideActivity?: boolean
  discards?: number
  coveredBottom?: () => number
}) {
  const parentRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const lockRef = useRef(new Compartment())
  const inputRef = useRef(new Compartment())
  const [menu, setMenu] = useState<MenuAt>()
  const adds = addFile !== undefined && !readOnly
  const shown = useMemo(() => {
    const added = Object.entries(files)

    return added.length === 0
      ? links
      : {
          ...links,
          added: Object.fromEntries(
            added.map(([name, file]) => [`${links.mediaFolder}/${name}`, file]),
          ),
        }
  }, [links, files])
  const latest = useRef({
    text,
    readOnly,
    docPath,
    links: shown,
    addFile,
    onChange,
    onBlur,
    onEscape,
    onOpenLink,
    coveredBottom,
  })

  useEffect(() => {
    latest.current = {
      text,
      readOnly,
      docPath,
      links: shown,
      addFile,
      onChange,
      onBlur,
      onEscape,
      onOpenLink,
      coveredBottom,
    }
  })

  // the editor is built once, so these read what changes through refs
  const [handlers] = useState(() => ({
    addFiles: async (added: File[]) => {
      for (const file of added) {
        const { addFile: store } = latest.current

        if (!store) {
          return
        }

        try {
          const prepared = await prepareMedia(file)
          await store(prepared.name, prepared.blob)
          const view = viewRef.current
          const { readOnly: locked, docPath: path, links: current } = latest.current

          if (view && !locked) {
            view.dispatch(insertMedia(view.state, prepared, path, current.mediaFolder))
          }
        } catch (error) {
          toast.error('The file was not added', {
            description: error instanceof Error ? error.message : undefined,
          })
        }
      }
    },
    pickFiles: () => pickerRef.current?.click(),
  }))
  const [input] = useState(() =>
    mediaInput({
      addFiles: (added) => void handlers.addFiles(added),
      pickFiles: handlers.pickFiles,
    }),
  )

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
          inputRef.current.of([]),
          ...markdownSource(latest.current.text),
          livePreview({
            docPath,
            links: () => latest.current.links,
            openLink: (href) => latest.current.onOpenLink(href),
            followOnClick: () => latest.current.readOnly,
          }),
          hideActivity ? hiddenActivity : [],
          EditorView.scrollMargins.of(() => ({ bottom: latest.current.coveredBottom?.() ?? 0 })),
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

    if (hideActivity) {
      loadSessionText(latest.current.text)(view)
    } else {
      view.dispatch(replaceText(view.state, latest.current.text))
    }
  }, [revision, hideActivity])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: linksChanged.of(null) })
  }, [shown])

  // the discarded edits are still in the history, and undoing one would type it a second time
  useEffect(() => {
    if (discards > 0 && viewRef.current) {
      forgetHistory(viewRef.current)
    }
  }, [discards])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: lockRef.current.reconfigure(readOnly ? lockedExtensions : []),
    })
  }, [readOnly])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: inputRef.current.reconfigure(adds ? input : []) })
  }, [adds, input, docPath, hideActivity])

  return (
    <>
      <div
        ref={parentRef}
        data-testid="live-markdown-editor"
        // the editor skips its own handlers on images and players, and the browser would open the file
        onDragOver={(e) => {
          if (adds && e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
          }
        }}
        onDrop={(e) => {
          if (adds && !e.isDefaultPrevented() && e.dataTransfer.files.length > 0) {
            e.preventDefault()
            void handlers.addFiles([...e.dataTransfer.files])
          }
        }}
        onContextMenu={(e) => {
          const view = viewRef.current
          const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch'

          // Shift keeps the browser's menu, with its spelling suggestions
          if (!adds || !view || e.shiftKey || touch) {
            return
          }

          e.preventDefault()
          const at = view.posAtCoords({ x: e.clientX, y: e.clientY })
          const { from, to } = view.state.selection.main

          if (at !== null && (at < from || at > to)) {
            view.dispatch({ selection: { anchor: at } })
          }

          setMenu({ x: e.clientX, y: e.clientY, selected: !view.state.selection.main.empty })
        }}
      />
      {adds && (
        <>
          <input
            ref={pickerRef}
            type="file"
            multiple
            accept={mediaAccept}
            hidden
            aria-label="Add image or video"
            onChange={(e) => {
              void handlers.addFiles([...(e.target.files ?? [])])
              // the same file can be picked again
              e.target.value = ''
            }}
          />
          <EditorMenu
            at={menu}
            view={() => viewRef.current}
            onClose={() => setMenu(undefined)}
            addFiles={(added) => void handlers.addFiles(added)}
            pickFiles={handlers.pickFiles}
          />
        </>
      )}
    </>
  )
}
