import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'

export function lineSeparatorOf(source: string): string {
  return source.includes('\r\n') ? '\r\n' : '\n'
}

export function markdownSource(source: string): Extension[] {
  return [
    EditorState.lineSeparator.of(lineSeparatorOf(source)),
    history(),
    keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
    markdown({ base: markdownLanguage }),
    EditorView.lineWrapping,
    EditorView.theme({
      '&': { height: '100%', backgroundColor: 'transparent' },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': { overflow: 'auto' },
    }),
  ]
}

export function sourceExtensions(source: string): Extension[] {
  return [
    ...markdownSource(source),
    syntaxHighlighting(defaultHighlightStyle),
    EditorView.theme({
      '.cm-scroller': { fontFamily: 'var(--font-mono, ui-monospace, monospace)' },
      '.cm-content': { padding: '1rem 1.5rem' },
    }),
  ]
}
