import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { type EditorState, type Extension, Prec, StateEffect, StateField } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  showTooltip,
  type Tooltip,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import { aloneOnLine, isVideoPath } from '../media'

function inCode(state: EditorState, pos: number): boolean {
  const tree = ensureSyntaxTree(state, pos, 100) ?? syntaxTree(state)

  for (let node = tree.resolveInner(pos, -1); node.parent; node = node.parent) {
    if (['FencedCode', 'CodeBlock', 'InlineCode'].includes(node.name)) {
      return true
    }
  }

  return false
}

function relativePath(docPath: string, target: string): string {
  const from = docPath.split('/').slice(0, -1)
  const to = target.split('/')
  let shared = 0

  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) {
    shared++
  }

  return [...from.slice(shared).map(() => '..'), ...to.slice(shared)].join('/')
}

export type Inserted = { name: string; stem: string }

// Puts an image at the cursor, and a link to a video on a line of its own.
export function insertMedia(
  state: EditorState,
  { name, stem }: Inserted,
  docPath: string,
  mediaFolder: string,
) {
  const { from, to } = state.selection.main
  const target = relativePath(docPath, `${mediaFolder}/${name}`)
  const video = isVideoPath(name)
  const first = state.doc.lineAt(from)
  const last = state.doc.lineAt(to)
  const before = first.text.slice(0, from - first.from)
  const after = last.text.slice(to - last.from)
  const lead = video && !aloneOnLine(before, '') ? state.lineBreak : ''
  // the cursor goes on to the next line, so that the file shows instead of its source
  const trail = video || after === '' ? state.lineBreak : ''
  const text = `${lead}${video ? '' : '!'}[${stem}](${target})${trail}`
  // a line break is one position, also where the file writes CRLF
  const length = state.toText(text).length

  return state.update({
    changes: { from, to, insert: text },
    selection: { anchor: from + length },
    scrollIntoView: true,
    userEvent: 'input',
  })
}

const closeSlash = StateEffect.define<null>()

function typedSlash(state: EditorState, from: number): boolean {
  const line = state.doc.lineAt(from)
  const before = line.text.slice(0, from - line.from)

  // asked after the "/", which is what turns an indented line into code
  return (before === '' || /\s$/.test(before)) && !inCode(state, from + 1)
}

// where the "/" that opened the list is
export const slashField = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    if (tr.effects.some((e) => e.is(closeSlash))) {
      return null
    }

    if (!tr.docChanged) {
      return tr.selection ? null : value
    }

    let opened: number | null = null

    if (tr.isUserEvent('input.type')) {
      tr.changes.iterChanges((_fromA, _toA, fromB, _toB, inserted) => {
        if (inserted.toString() === '/' && typedSlash(tr.state, fromB)) {
          opened = fromB
        }
      })
    }

    return opened
  },
})

class HintWidget extends WidgetType {
  eq() {
    return true
  }

  toDOM() {
    const span = document.createElement('span')
    span.className = 'pointer-events-none text-muted-foreground select-none'
    span.textContent = 'Type / to add an image or video'
    span.setAttribute('aria-hidden', 'true')

    return span
  }
}

function hintFor(view: EditorView): DecorationSet {
  const { main } = view.state.selection
  const line = view.state.doc.lineAt(main.head)

  if (!view.hasFocus || !main.empty || line.length > 0 || inCode(view.state, line.from)) {
    return Decoration.none
  }

  return Decoration.set(Decoration.widget({ widget: new HintWidget(), side: 1 }).range(line.from))
}

const hint = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = hintFor(view)
    }

    update(update: ViewUpdate) {
      this.decorations = hintFor(update.view)
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

export function mediaInput({
  addFiles,
  pickFiles,
}: {
  addFiles: (files: File[]) => void
  pickFiles: () => void
}): Extension {
  const choose = (view: EditorView) => {
    const at = view.state.field(slashField)

    if (at === null) {
      return false
    }

    view.dispatch({ changes: { from: at, to: at + 1 }, effects: closeSlash.of(null) })
    pickFiles()

    return true
  }

  const tooltip = showTooltip.from(slashField, (pos): Tooltip | null =>
    pos === null
      ? null
      : {
          pos,
          create: (view) => {
            const dom = document.createElement('div')
            dom.className = 'rounded-lg border border-border bg-popover p-1 shadow-md'
            const item = document.createElement('button')
            item.type = 'button'
            item.className =
              'block cursor-pointer rounded-md bg-accent px-2 py-1 text-sm text-accent-foreground'
            item.textContent = 'Image or video'
            item.addEventListener('mousedown', (e) => e.preventDefault())
            item.addEventListener('click', () => choose(view))
            dom.append(item)

            return { dom }
          },
        },
  )

  // The task panel closes on Escape before the editor hears of the key, so the window hears it first.
  const escape = ViewPlugin.fromClass(
    class {
      private readonly onKey: (e: KeyboardEvent) => void

      constructor(view: EditorView) {
        this.onKey = (e) => {
          if (e.key === 'Escape' && view.state.field(slashField) !== null) {
            e.preventDefault()
            e.stopPropagation()
            view.dispatch({ effects: closeSlash.of(null) })
          }
        }
        window.addEventListener('keydown', this.onKey, true)
      }

      destroy() {
        window.removeEventListener('keydown', this.onKey, true)
      }
    },
  )

  return [
    slashField,
    tooltip,
    escape,
    hint,
    EditorView.theme({ '.cm-tooltip': { border: 'none', background: 'transparent' } }),
    Prec.highest(keymap.of([{ key: 'Enter', run: choose }])),
    EditorView.domEventHandlers({
      blur: (_event, view) => {
        if (view.state.field(slashField) !== null) {
          view.dispatch({ effects: closeSlash.of(null) })
        }
      },
      paste: (event) => {
        const data = event.clipboardData

        // a paste that also has text pastes the text
        if (!data || data.files.length === 0 || data.getData('text/plain') !== '') {
          return false
        }

        event.preventDefault()
        addFiles([...data.files])

        return true
      },
      drop: (event, view) => {
        const files = event.dataTransfer?.files

        if (!files || files.length === 0) {
          return false
        }

        event.preventDefault()
        const at = view.posAtCoords({ x: event.clientX, y: event.clientY })

        if (at !== null) {
          view.dispatch({ selection: { anchor: at } })
        }

        addFiles([...files])

        return true
      },
    }),
  ]
}
