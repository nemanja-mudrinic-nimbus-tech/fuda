import type { EditorView } from '@codemirror/view'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type MenuAt = { x: number; y: number; selected: boolean }

function selection(view: EditorView): string {
  const { from, to } = view.state.selection.main

  return view.state.sliceDoc(from, to)
}

async function copy(view: EditorView, cut: boolean) {
  const text = selection(view)

  try {
    await navigator.clipboard.writeText(text)
  } catch {
    toast.error('The text could not be copied')

    return
  }

  if (cut && selection(view) === text) {
    view.dispatch({ ...view.state.replaceSelection(''), userEvent: 'delete.cut' })
  }
}

// The menu cannot send a paste event, so the clipboard is read and the same rule applied: text wins.
async function paste(view: EditorView, addFiles: (files: File[]) => void) {
  try {
    const items = await navigator.clipboard.read()
    const textItem = items.find((item) => item.types.includes('text/plain'))

    if (textItem) {
      const text = await (await textItem.getType('text/plain')).text()
      view.dispatch({ ...view.state.replaceSelection(text), userEvent: 'input.paste' })

      return
    }

    const files: File[] = []

    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/') || t.startsWith('video/'))

      if (type) {
        files.push(new File([await item.getType(type)], 'pasted', { type }))
      }
    }

    addFiles(files)
  } catch {
    toast.error('The clipboard could not be read', { description: 'Use the keyboard to paste.' })
  }
}

export function EditorMenu({
  at,
  view,
  onClose,
  addFiles,
  pickFiles,
}: {
  at: MenuAt | undefined
  view: () => EditorView | null
  onClose: () => void
  addFiles: (files: File[]) => void
  pickFiles: () => void
}) {
  const run = (action: (editor: EditorView) => void) => () => {
    const editor = view()

    if (editor) {
      action(editor)
    }
  }

  return (
    <DropdownMenu open={at !== undefined} onOpenChange={(open) => !open && onClose()}>
      {createPortal(
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="fixed size-0" style={{ left: at?.x, top: at?.y }} />
        </DropdownMenuTrigger>,
        document.body,
      )}
      <DropdownMenuContent
        align="start"
        sideOffset={0}
        className="min-w-48"
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          view()?.focus()
        }}
      >
        <DropdownMenuItem
          disabled={!at?.selected}
          onSelect={run((editor) => void copy(editor, true))}
        >
          Cut
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!at?.selected}
          onSelect={run((editor) => void copy(editor, false))}
        >
          Copy
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={run((editor) => void paste(editor, addFiles))}>
          Paste
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={pickFiles}>Add image or video</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
