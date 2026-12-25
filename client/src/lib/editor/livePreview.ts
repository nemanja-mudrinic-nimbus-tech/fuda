import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import { type LinkData, linkResolver, renderMarkdown, type LinkResolver } from '../markdown'
import { aloneOnLine, hydrateMedia, type Media, mediaElement } from '../media'
import { renderMermaidSvg } from '../mermaid'
import { proseClasses } from '../prose'
import { type FrontMatterField, frontMatterFields } from '../frontMatter'

export type LivePreviewOptions = {
  docPath: string
  links: () => LinkData
  openLink: (href: string) => void
  followOnClick?: () => boolean
}

const hidden = Decoration.replace({})

const mono = 'var(--font-mono, ui-monospace, monospace)'

const focusEffect = StateEffect.define<boolean>()

// the links changed, which no change of the text tells the preview
export const linksChanged = StateEffect.define<null>()

const focusField = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    return tr.effects.reduce((focused, e) => (e.is(focusEffect) ? e.value : focused), value)
  },
})

const trackFocus = EditorView.focusChangeEffect.of((_state, focusing) => focusEffect.of(focusing))

function touches(state: EditorState, from: number, to: number): boolean {
  return (
    state.field(focusField) &&
    state.selection.ranges.some((range) => range.from <= to && range.to >= from)
  )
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

function placeCursorOnClick(element: HTMLElement, view: EditorView) {
  element.addEventListener('mousedown', (e) => {
    e.preventDefault()
    view.dispatch({ selection: { anchor: view.posAtDOM(element) } })
    view.focus()
  })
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
  readonly checked: boolean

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

class MediaWidget extends WidgetType {
  readonly media: Media
  private readonly key: string

  constructor(media: Media) {
    super()
    this.media = media
    this.key = JSON.stringify(media)
  }

  // an equal widget keeps its element, so a video plays on while the text around it changes
  eq(other: MediaWidget) {
    return other.key === this.key
  }

  toDOM(view: EditorView) {
    const box = document.createElement('span')
    const media = mediaElement(this.media)

    if (media instanceof HTMLImageElement) {
      media.className = 'cm-lp-image'
    } else {
      box.className = 'cm-lp-media'
    }

    box.append(media)
    box.addEventListener('mousedown', (e) => {
      if (!(e.target as HTMLElement).closest('button, video, a')) {
        e.preventDefault()
        view.dispatch({ selection: { anchor: view.posAtDOM(box) } })
        view.focus()
      }
    })
    // neither event bubbles
    box.addEventListener('load', () => view.requestMeasure(), true)
    box.addEventListener('loadedmetadata', () => view.requestMeasure(), true)

    return box
  }

  ignoreEvent() {
    return true
  }
}

const mermaidSvgs = new Map<string, string>()

class MermaidWidget extends WidgetType {
  readonly code: string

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
    const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    const cacheKey = `${theme}\n${this.code}`
    const cached = mermaidSvgs.get(cacheKey)

    if (cached) {
      box.innerHTML = cached
    } else {
      box.textContent = 'Rendering diagram…'
      renderMermaidSvg(this.code)
        .then((svg) => {
          mermaidSvgs.set(cacheKey, svg)
          box.innerHTML = svg
        })
        .catch((error: unknown) => {
          box.textContent = error instanceof Error ? error.message : 'This diagram cannot be drawn'
          box.classList.add('cm-lp-mermaid-error')
        })
        .finally(() => view.requestMeasure())
    }

    placeCursorOnClick(box, view)

    return box
  }

  ignoreEvent() {
    return true
  }
}

class TableWidget extends WidgetType {
  readonly text: string
  readonly html: string

  constructor(text: string, html: string) {
    super()
    this.text = text
    this.html = html
  }

  eq(other: TableWidget) {
    return other.text === this.text && other.html === this.html
  }

  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = `cm-lp-block cm-lp-table ${proseClasses}`
    box.innerHTML = this.html
    hydrateMedia(box)
    placeCursorOnClick(box.querySelector('table') ?? box, view)

    return box
  }

  ignoreEvent() {
    return true
  }
}

class FrontMatterWidget extends WidgetType {
  readonly fields: FrontMatterField[]

  constructor(fields: FrontMatterField[]) {
    super()
    this.fields = fields
  }

  eq(other: FrontMatterWidget) {
    return (
      other.fields.length === this.fields.length &&
      other.fields.every((f, i) => f.key === this.fields[i].key && f.value === this.fields[i].value)
    )
  }

  toDOM(view: EditorView) {
    const box = document.createElement('div')
    box.className = 'cm-lp-block cm-lp-frontmatter-box'

    for (const { key, value } of this.fields) {
      const row = document.createElement('div')
      row.className = 'cm-lp-frontmatter-row'
      const name = document.createElement('span')
      name.className = 'cm-lp-frontmatter-key'
      name.textContent = key
      const text = document.createElement('span')
      text.className = 'cm-lp-frontmatter-value'
      text.textContent = value
      text.title = value
      row.append(name, text)
      box.append(row)
    }

    if (this.fields.length === 0) {
      box.textContent = 'Front matter'
    }

    placeCursorOnClick(box, view)

    return box
  }

  ignoreEvent() {
    return true
  }
}

type Renderers = {
  resolver: () => LinkResolver
  table: (text: string) => string
}

function renderers({ docPath, links }: LivePreviewOptions): Renderers {
  let resolved: { links: LinkData; resolver: LinkResolver } | undefined
  let tablesFor: LinkData | undefined
  const tables = new Map<string, string>()

  return {
    resolver() {
      const current = links()

      if (resolved?.links !== current) {
        resolved = { links: current, resolver: linkResolver(current, docPath) }
      }

      return resolved.resolver
    },
    table(text) {
      const current = links()

      if (tablesFor !== current) {
        tables.clear()
        tablesFor = current
      }

      let html = tables.get(text)

      if (html === undefined) {
        html = renderMarkdown(text, docPath, current)
        tables.set(text, html)
      }

      return html
    },
  }
}

function lineClasses(
  state: EditorState,
  from: number,
  to: number,
  className: string,
): Range<Decoration>[] {
  const decoration = Decoration.line({ class: className })
  const lines: Range<Decoration>[] = []

  for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) {
    lines.push(decoration.range(state.doc.line(n).from))
  }

  return lines
}

function hideWithSpace(state: EditorState, from: number, to: number): Range<Decoration> {
  return hidden.range(from, state.sliceDoc(to, to + 1) === ' ' ? to + 1 : to)
}

// The media stays under its Markdown while that is edited. Without it the panel would shrink at once, and
// WebKit then sometimes leaves the whole panel white.
function showMedia(state: EditorState, from: number, to: number, media: Media): Range<Decoration> {
  const widget = new MediaWidget(media)

  return touches(state, from, to)
    ? Decoration.widget({ widget, side: 1 }).range(to)
    : Decoration.replace({ widget }).range(from, to)
}

function inlineDecorations(state: EditorState, render: Renderers): DecorationSet {
  const out: Range<Decoration>[] = []
  const skipBefore = frontMatterEnd(state)

  if (skipBefore > 0) {
    out.push(...lineClasses(state, 0, skipBefore, 'cm-lp-frontmatter'))
  }

  syntaxTree(state).iterate({
    from: skipBefore,
    enter(node) {
      if (node.to <= skipBefore) {
        return false
      }

      const { name, from, to } = node
      const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name)

      if (heading) {
        out.push(...lineClasses(state, from, to, `cm-lp-h${heading[1]}`))
      } else if (name === 'HeaderMark' && node.node.parent?.name.startsWith('ATX')) {
        if (!lineTouches(state, from, to)) {
          out.push(hideWithSpace(state, from, to))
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
      } else if (name === 'Link') {
        const marks = node.node.getChildren('LinkMark')

        if (marks.length >= 2) {
          const url = node.node.getChild('URL')
          const dest = url ? state.sliceDoc(url.from, url.to) : undefined
          const line = state.doc.lineAt(from)
          const video =
            dest !== undefined &&
            to <= line.to &&
            aloneOnLine(line.text.slice(0, from - line.from), line.text.slice(to - line.from))
              ? render.resolver().video(dest, state.sliceDoc(marks[0].to, marks[1].from))
              : undefined

          if (video) {
            out.push(showMedia(state, from, to, video))

            return false
          }

          if (touches(state, from, to)) {
            return
          }

          const href = dest !== undefined ? render.resolver().link(dest) : undefined
          out.push(hidden.range(marks[0].from, marks[0].to))
          out.push(
            Decoration.mark({
              class: 'cm-lp-link',
              attributes: href ? { 'data-href': href } : undefined,
            }).range(marks[0].to, marks[1].from),
          )
          out.push(hidden.range(marks[1].from, to))
        }
      } else if (name === 'Image') {
        const alt = /^!\[([^\]]*)\]/.exec(state.sliceDoc(from, to))?.[1] ?? ''
        const url = node.node.getChild('URL')

        if (url) {
          const media = render.resolver().media(state.sliceDoc(url.from, url.to), alt)
          out.push(showMedia(state, from, to, media))
        }
      } else if (name === 'ListItem') {
        out.push(...lineClasses(state, from, from, 'cm-lp-item'))
      } else if (name === 'ListMark' && node.node.parent?.parent?.name === 'BulletList') {
        if (!lineTouches(state, from, to)) {
          out.push(
            node.node.parent.getChild('Task')
              ? hideWithSpace(state, from, to)
              : Decoration.replace({ widget: new BulletWidget() }).range(from, to),
          )
        }
      } else if (name === 'TaskMarker') {
        const checked = state.sliceDoc(from, to).toLowerCase() === '[x]'
        out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(from, to))
      } else if (name === 'Blockquote') {
        out.push(...lineClasses(state, from, to, 'cm-lp-quote'))
      } else if (name === 'QuoteMark' && !lineTouches(state, from, to)) {
        out.push(hideWithSpace(state, from, to))
      } else if (name === 'HorizontalRule' && !lineTouches(state, from, to)) {
        out.push(Decoration.replace({ widget: new RuleWidget() }).range(from, to))
      } else if (name === 'FencedCode') {
        out.push(...lineClasses(state, from, to, 'cm-lp-codeblock'))
      }
    },
  })

  return Decoration.set(out, true)
}

function blockDecorations(state: EditorState, render: Renderers): DecorationSet {
  const out: Range<Decoration>[] = []
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state)
  const skipBefore = frontMatterEnd(state)

  if (skipBefore > 0 && !touches(state, 0, skipBefore)) {
    const lines = state.sliceDoc(0, skipBefore).split(/\r?\n/).slice(1, -1)
    out.push(
      Decoration.replace({
        widget: new FrontMatterWidget(frontMatterFields(lines)),
        block: true,
      }).range(0, skipBefore),
    )
  }

  tree.iterate({
    from: skipBefore,
    enter(node) {
      if (node.to <= skipBefore) {
        return false
      }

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
        const text = state.sliceDoc(node.from, node.to)
        out.push(
          Decoration.replace({
            widget: new TableWidget(text, render.table(text)),
            block: true,
          }).range(node.from, node.to),
        )
      }
    },
  })

  return Decoration.set(out, true)
}

export function livePreview(options: LivePreviewOptions): Extension {
  const render = renderers(options)

  const inline = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = inlineDecorations(view.state, render)
      }

      update(update: ViewUpdate) {
        this.decorations = inlineDecorations(update.state, render)
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

  const blocks = StateField.define<DecorationSet>({
    create: (state) => blockDecorations(state, render),
    update(value, tr) {
      return tr.docChanged ||
        tr.selection ||
        tr.effects.some((e) => e.is(focusEffect) || e.is(linksChanged))
        ? blockDecorations(tr.state, render)
        : value
    },
    provide: (field) => EditorView.decorations.from(field),
  })

  const followLinks = EditorView.domEventHandlers({
    click(event) {
      const link = (event.target as HTMLElement).closest<HTMLElement>('[data-href]')

      if (!link?.dataset.href || !(event.metaKey || event.ctrlKey || options.followOnClick?.())) {
        return false
      }

      event.preventDefault()
      options.openLink(link.dataset.href)

      return true
    },
  })

  return [
    focusField,
    trackFocus,
    inline,
    blocks,
    followLinks,
    EditorView.theme({
      '&': { backgroundColor: 'transparent' },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': { fontFamily: 'inherit', fontSize: 'var(--text-base)', lineHeight: '1.714' },
      // without a minimum of 0 a wide table stretches the whole text instead of scrolling in its box
      '.cm-content': {
        padding: '0',
        minWidth: '0',
        minHeight: '50vh',
        caretColor: 'var(--foreground)',
      },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
        { background: 'color-mix(in oklab, var(--primary) 25%, transparent)' },
      '.cm-lp-h1, .cm-lp-h2, .cm-lp-h3, .cm-lp-h4, .cm-lp-h5, .cm-lp-h6': {
        color: 'var(--heading)',
      },
      '.cm-lp-h1': {
        fontSize: 'var(--text-3xl)',
        fontWeight: '700',
        lineHeight: 'var(--text-3xl--line-height)',
      },
      '.cm-lp-h2': {
        fontSize: 'var(--text-xl)',
        fontWeight: '650',
        lineHeight: 'var(--text-xl--line-height)',
      },
      '.cm-lp-h3': {
        fontSize: 'var(--text-lg)',
        fontWeight: '600',
        lineHeight: 'var(--text-lg--line-height)',
      },
      '.cm-lp-h4, .cm-lp-h5, .cm-lp-h6': { fontWeight: '600' },
      '.cm-lp-StrongEmphasis': { fontWeight: '700' },
      '.cm-lp-Emphasis': { fontStyle: 'italic' },
      '.cm-lp-Strikethrough': { textDecoration: 'line-through' },
      '.cm-lp-code': {
        fontFamily: mono,
        backgroundColor: 'var(--muted)',
        borderRadius: 'var(--radius-sm)',
        padding: '0 0.2rem',
        fontSize: '0.875em',
      },
      '.cm-lp-link': { color: 'var(--primary)', textDecoration: 'underline' },
      '.cm-lp-link[data-href]': { cursor: 'pointer' },
      // the space between list items in the read view
      '.cm-line.cm-lp-item': { paddingTop: '0.286em' },
      '.cm-lp-quote': { borderLeft: '3px solid var(--border)', paddingLeft: '0.75rem !important' },
      '.cm-lp-codeblock': {
        fontFamily: mono,
        backgroundColor: 'var(--muted)',
        fontSize: '0.875em',
      },
      '.cm-lp-frontmatter': {
        fontFamily: mono,
        color: 'var(--muted-foreground)',
        fontSize: 'var(--text-xs)',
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
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
      },
      // a block in the line would get an empty line of text above and below it
      '.cm-lp-media': { display: 'inline-block', width: '100%', verticalAlign: 'top' },
      '.cm-lp-frontmatter-box': {
        cursor: 'pointer',
        padding: '0.5rem 0.75rem',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        backgroundColor: 'color-mix(in oklab, var(--muted) 40%, transparent)',
        color: 'var(--muted-foreground)',
        fontSize: 'var(--text-xs)',
      },
      '.cm-lp-frontmatter-row': { display: 'flex', gap: '0.75rem', fontFamily: mono },
      '.cm-lp-frontmatter-key': { flexShrink: '0' },
      '.cm-lp-frontmatter-value': {
        minWidth: '0',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        color: 'var(--foreground)',
      },
      '.cm-lp-block': { margin: '0.5rem 0' },
      // Line wrapping is inherited from the editor. It would break table columns inside words, and
      // cut diagram labels, whose boxes Mermaid measures outside the editor. An error keeps it.
      '.cm-lp-table, .cm-lp-mermaid:not(.cm-lp-mermaid-error)': {
        whiteSpace: 'normal',
        wordBreak: 'normal',
        overflowWrap: 'normal',
      },
      '.cm-lp-mermaid svg': { maxWidth: '100%', height: 'auto' },
      '.cm-lp-mermaid-error': { color: 'var(--destructive)', fontSize: 'var(--text-sm)' },
    }),
  ]
}
