import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { type EditorState, type Extension, type Range, StateField } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import { resolveAsset } from './assets'
import { renderMermaidInto } from './mermaid'

const hidden = Decoration.replace({})

function touches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from)
}

function lineTouches(state: EditorState, from: number, to: number): boolean {
  return touches(state, state.doc.lineAt(from).from, state.doc.lineAt(to).to)
}

function frontMatterEnd(state: EditorState): number {
  if (state.doc.line(1).text.trimEnd() !== '---') {
    return 0
  }

  for (let n = 2; n <= Math.min(state.doc.lines, 200); n++) {
    if (state.doc.line(n).text.trimEnd() === '---') {
      return state.doc.line(n).to
    }
  }

  return 0
}

class BulletWidget extends WidgetType {
  eq() {
    return true
  }

  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-lp-bullet'
    span.textContent = '•'

    return span
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true
  }

  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-lp-rule'

    return span
  }
}

class CheckboxWidget extends WidgetType {
  checked: boolean

  constructor(checked: boolean) {
    super()
    this.checked = checked
  }

  eq(other: CheckboxWidget) {
    return other.checked === this.checked
  }

  toDOM(view: EditorView) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = this.checked
    input.addEventListener('mousedown', (e) => e.preventDefault())
    input.addEventListener('click', () => {
      const from = view.posAtDOM(input)
      view.dispatch({ changes: { from: from + 1, to: from + 2, insert: this.checked ? ' ' : 'x' } })
    })

    return input
  }

  ignoreEvent() {
    return false
  }
}

class ImageWidget extends WidgetType {
  alt: string
  src: string

  constructor(alt: string, src: string) {
    super()
    this.alt = alt
    this.src = src
  }

  eq(other: ImageWidget) {
    return other.alt === this.alt && other.src === this.src
  }

  toDOM(view: EditorView) {
    const img = document.createElement('img')
    img.alt = this.alt
    img.src = this.src
    img.className = 'cm-lp-image'
    img.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(img) } })
      view.focus()
    })

    return img
  }

  ignoreEvent() {
    return true
  }
}

const mermaidCache = new Map<string, string>()

class MermaidWidget extends WidgetType {
  code: string

  constructor(code: string) {
    super()
    this.code = code
  }

  eq(other: MermaidWidget) {
    return other.code === this.code
  }

  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = 'cm-lp-block cm-lp-mermaid'
    const cached = mermaidCache.get(this.code)

    if (cached) {
      box.innerHTML = cached
    } else {
      box.textContent = 'Rendering diagram…'
      void renderMermaidInto(box, this.code, () => false).then(() => {
        mermaidCache.set(this.code, box.innerHTML)
        view.requestMeasure()
      })
    }

    box.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(box) } })
      view.focus()
    })

    return box
  }

  ignoreEvent() {
    return true
  }
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'))
}

class TableWidget extends WidgetType {
  text: string

  constructor(text: string) {
    super()
    this.text = text
  }

  eq(other: TableWidget) {
    return other.text === this.text
  }

  toDOM(view: EditorView) {
    const [header, , ...rows] = this.text.split('\n')
    const table = document.createElement('table')
    table.className = 'cm-lp-block cm-lp-table'
    const head = table.createTHead().insertRow()

    for (const cell of tableCells(header)) {
      head.appendChild(document.createElement('th')).textContent = cell
    }

    const body = table.createTBody()

    for (const row of rows) {
      const tr = body.insertRow()

      for (const cell of tableCells(row)) {
        tr.insertCell().textContent = cell
      }
    }

    table.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(table) } })
      view.focus()
    })

    return table
  }

  ignoreEvent() {
    return true
  }
}

function inlineDecorations(state: EditorState, docPath: string): DecorationSet {
  const out: Range<Decoration>[] = []
  const skipBefore = frontMatterEnd(state)

  for (let n = 1; skipBefore > 0 && n <= state.doc.lineAt(skipBefore).number; n++) {
    out.push(Decoration.line({ class: 'cm-lp-frontmatter' }).range(state.doc.line(n).from))
  }

  syntaxTree(state).iterate({
    from: skipBefore,
    enter(node) {
      const { name, from, to } = node
      const heading = /^ATXHeading(\d)$/.exec(name)

      if (heading) {
        out.push(
          Decoration.line({ class: `cm-lp-h${heading[1]}` }).range(state.doc.lineAt(from).from),
        )
      } else if (/^SetextHeading(\d)$/.test(name)) {
        const level = name.slice(-1)

        for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) {
          out.push(Decoration.line({ class: `cm-lp-h${level}` }).range(state.doc.line(n).from))
        }
      } else if (name === 'HeaderMark' && node.node.parent?.name.startsWith('ATX')) {
        if (!lineTouches(state, from, to)) {
          const end = state.sliceDoc(to, to + 1) === ' ' ? to + 1 : to
          out.push(hidden.range(from, end))
        }
      } else if (name === 'Emphasis' || name === 'StrongEmphasis' || name === 'Strikethrough') {
        out.push(Decoration.mark({ class: `cm-lp-${name}` }).range(from, to))
      } else if (name === 'InlineCode') {
        out.push(Decoration.mark({ class: 'cm-lp-code' }).range(from, to))
      } else if (name === 'EmphasisMark' || name === 'CodeMark' || name === 'StrikethroughMark') {
        const parent = node.node.parent

        if (parent && parent.name !== 'FencedCode' && !touches(state, parent.from, parent.to)) {
          out.push(hidden.range(from, to))
        }
      } else if (name === 'Link' && !touches(state, from, to)) {
        const marks = node.node.getChildren('LinkMark')

        if (marks.length >= 2) {
          out.push(hidden.range(marks[0].from, marks[0].to))
          out.push(Decoration.mark({ class: 'cm-lp-link' }).range(marks[0].to, marks[1].from))
          out.push(hidden.range(marks[1].from, to))
        }
      } else if (name === 'Image' && !touches(state, from, to)) {
        const alt = /^!\[([^\]]*)\]/.exec(state.sliceDoc(from, to))?.[1] ?? ''
        const url = node.node.getChild('URL')
        const src = url ? state.sliceDoc(url.from, url.to) : ''
        out.push(
          Decoration.replace({ widget: new ImageWidget(alt, resolveAsset(src, docPath)) }).range(
            from,
            to,
          ),
        )
      } else if (name === 'ListMark' && node.node.parent?.parent?.name === 'BulletList') {
        if (!lineTouches(state, from, to)) {
          out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to))
        }
      } else if (name === 'TaskMarker') {
        const checked = state.sliceDoc(from, to).toLowerCase() === '[x]'
        out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(from, to))
      } else if (name === 'Blockquote') {
        for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) {
          out.push(Decoration.line({ class: 'cm-lp-quote' }).range(state.doc.line(n).from))
        }
      } else if (name === 'QuoteMark' && !lineTouches(state, from, to)) {
        const end = state.sliceDoc(to, to + 1) === ' ' ? to + 1 : to
        out.push(hidden.range(from, end))
      } else if (name === 'HorizontalRule' && !lineTouches(state, from, to)) {
        out.push(Decoration.replace({ widget: new RuleWidget() }).range(from, to))
      } else if (name === 'FencedCode') {
        for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) {
          out.push(Decoration.line({ class: 'cm-lp-codeblock' }).range(state.doc.line(n).from))
        }
      }
    },
  })

  return Decoration.set(out, true)
}

function blockDecorations(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = []
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state)
  const skipBefore = frontMatterEnd(state)

  tree.iterate({
    from: skipBefore,
    enter(node) {
      if (touches(state, node.from, node.to)) {
        return
      }

      if (node.name === 'FencedCode') {
        const info = node.node.getChild('CodeInfo')
        const text = node.node.getChild('CodeText')

        if (info && text && state.sliceDoc(info.from, info.to).trim() === 'mermaid') {
          out.push(
            Decoration.replace({
              widget: new MermaidWidget(state.sliceDoc(text.from, text.to)),
              block: true,
            }).range(node.from, node.to),
          )
        }
      } else if (node.name === 'Table') {
        out.push(
          Decoration.replace({
            widget: new TableWidget(state.sliceDoc(node.from, node.to)),
            block: true,
          }).range(node.from, node.to),
        )
      }
    },
  })

  return Decoration.set(out, true)
}

export function livePreview(docPath: string): Extension {
  const inline = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = inlineDecorations(view.state, docPath)
      }

      update(update: ViewUpdate) {
        this.decorations = inlineDecorations(update.state, docPath)
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

  const blocks = StateField.define<DecorationSet>({
    create: blockDecorations,
    update(value, tr) {
      return tr.docChanged || tr.selection ? blockDecorations(tr.state) : value
    },
    provide: (field) => EditorView.decorations.from(field),
  })

  return [
    inline,
    blocks,
    EditorView.theme({
      '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.7' },
      '.cm-content': { maxWidth: '48rem', margin: '0 auto', padding: '1.5rem 1rem' },
      '.cm-lp-h1': { fontSize: '1.6em', fontWeight: '700', lineHeight: '1.3' },
      '.cm-lp-h2': { fontSize: '1.3em', fontWeight: '650', lineHeight: '1.4' },
      '.cm-lp-h3': { fontSize: '1.15em', fontWeight: '600' },
      '.cm-lp-h4, .cm-lp-h5, .cm-lp-h6': { fontWeight: '600' },
      '.cm-lp-StrongEmphasis': { fontWeight: '700' },
      '.cm-lp-Emphasis': { fontStyle: 'italic' },
      '.cm-lp-Strikethrough': { textDecoration: 'line-through' },
      '.cm-lp-code': {
        fontFamily: 'var(--font-mono, ui-monospace, monospace)',
        backgroundColor: 'var(--muted)',
        borderRadius: '0.25rem',
        padding: '0 0.2rem',
      },
      '.cm-lp-link': { color: 'var(--primary)', textDecoration: 'underline' },
      '.cm-lp-quote': { borderLeft: '3px solid var(--border)', paddingLeft: '0.75rem !important' },
      '.cm-lp-codeblock': {
        fontFamily: 'var(--font-mono, ui-monospace, monospace)',
        backgroundColor: 'var(--muted)',
        fontSize: '0.9em',
      },
      '.cm-lp-frontmatter': {
        fontFamily: 'var(--font-mono, ui-monospace, monospace)',
        color: 'var(--muted-foreground)',
        fontSize: '0.8em',
      },
      '.cm-lp-bullet': { display: 'inline-block', width: '1em', textAlign: 'center' },
      '.cm-lp-rule': {
        display: 'inline-block',
        width: '100%',
        borderTop: '1px solid var(--border)',
        verticalAlign: 'middle',
      },
      '.cm-lp-image': {
        maxWidth: '100%',
        borderRadius: '0.5rem',
        border: '1px solid var(--border)',
      },
      '.cm-lp-block': { margin: '0.5rem 0' },
      '.cm-lp-table': { borderCollapse: 'collapse', fontSize: '0.9em' },
      '.cm-lp-table th, .cm-lp-table td': {
        border: '1px solid var(--border)',
        padding: '0.3rem 0.6rem',
      },
      '.cm-lp-mermaid svg': { maxWidth: '100%', height: 'auto' },
    }),
  ]
}
