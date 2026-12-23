import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { Language, LanguageSupport, defineLanguageFacet, syntaxTree } from '@codemirror/language'
import {
  Compartment,
  EditorState,
  type Extension,
  type StateCommand,
  Text,
  type TransactionSpec,
} from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { GFM, parser } from '@lezer/markdown'

export const markdownLanguage = new LanguageSupport(
  new Language(defineLanguageFacet(), parser.configure(GFM), [], 'markdown'),
)

// CodeMirror splits only at the separator, so a lone LF in a CRLF text would glue two lines
export function lineSeparatorOf(source: string): string {
  return source.includes('\r\n') && !/(?<!\r)\n/.test(source) ? '\r\n' : '\n'
}

const lineSeparator = new Compartment()

const listItem = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/

export const continueList: StateCommand = ({ state, dispatch }) => {
  const range = state.selection.main

  if (!range.empty) {
    return false
  }

  const line = state.doc.lineAt(range.head)
  const match = listItem.exec(line.text)

  if (!match || range.head < line.from + match[0].length) {
    return false
  }

  for (let node = syntaxTree(state).resolveInner(range.head, -1); node.parent; node = node.parent) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') {
      return false
    }
  }

  if (line.text.slice(match[0].length).trim() === '') {
    dispatch(
      state.update({
        changes: { from: line.from, to: line.to, insert: '' },
        selection: { anchor: line.from },
        userEvent: 'input',
      }),
    )

    return true
  }

  const [, indent, marker, gap, task] = match
  const number = /^(\d+)([.)])$/.exec(marker)
  const next = number ? `${Number(number[1]) + 1}${number[2]}` : marker
  const item = `${indent}${next}${gap}${task ? '[ ] ' : ''}`

  dispatch(
    state.update({
      changes: { from: range.head, insert: state.lineBreak + item },
      selection: { anchor: range.head + 1 + item.length },
      scrollIntoView: true,
      userEvent: 'input',
    }),
  )

  return true
}

export function markdownSource(source: string): Extension[] {
  return [
    lineSeparator.of(EditorState.lineSeparator.of(lineSeparatorOf(source))),
    history(),
    keymap.of([{ key: 'Enter', run: continueList }, ...defaultKeymap, ...historyKeymap]),
    markdownLanguage,
    EditorView.lineWrapping,
  ]
}

export function replaceText(state: EditorState, text: string): TransactionSpec {
  const separator = lineSeparatorOf(text)
  const next = Text.of(text.split(separator))

  // the lines held so far were split at the other separator, so none of them can be kept
  if (separator !== state.lineBreak) {
    return {
      changes: { from: 0, to: state.doc.length, insert: next },
      effects: lineSeparator.reconfigure(EditorState.lineSeparator.of(separator)),
    }
  }

  // compared as CodeMirror counts them: a CRLF line break is one position, not two
  const { from, to, insert } = changeBetween(state.doc.toString(), next.toString())

  return { changes: { from, to, insert: next.slice(from, from + insert.length) } }
}

export function changeBetween(before: string, after: string) {
  let start = 0

  while (start < before.length && start < after.length && before[start] === after[start]) {
    start++
  }

  let beforeEnd = before.length
  let afterEnd = after.length

  while (beforeEnd > start && afterEnd > start && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd--
    afterEnd--
  }

  return { from: start, to: beforeEnd, insert: after.slice(start, afterEnd) }
}
