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
import { diffIndices } from 'node-diff3'
import { lines } from '../merge'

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

const undoHistory = new Compartment()

export function markdownSource(source: string): Extension[] {
  return [
    lineSeparator.of(EditorState.lineSeparator.of(lineSeparatorOf(source))),
    undoHistory.of(history()),
    keymap.of([{ key: 'Enter', run: continueList }, ...defaultKeymap, ...historyKeymap]),
    markdownLanguage,
    EditorView.lineWrapping,
  ]
}

// the history field keeps its events through a reconfigure, unless it is gone for one transaction
export const forgetHistory: StateCommand = (target) => {
  target.dispatch(target.state.update({ effects: undoHistory.reconfigure([]) }))
  target.dispatch(target.state.update({ effects: undoHistory.reconfigure(history()) }))

  return true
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
  const before = lines(state.doc.toString())
  const after = lines(next.toString())
  const beforeStarts = lineStarts(before)
  const afterStarts = lineStarts(after)

  // one change per group of lines, so that the caret and the undo history stay on the lines between
  return {
    changes: diffIndices(before, after).map(({ buffer1, buffer2 }) => {
      const [from, count] = buffer1
      const [nextFrom, nextCount] = buffer2
      // a line break both sides end with stays, so that undo cannot type between it and a heading
      const kept =
        count &&
        nextCount &&
        before[from + count - 1].endsWith('\n') &&
        after[nextFrom + nextCount - 1].endsWith('\n')
          ? 1
          : 0

      return {
        from: beforeStarts[from],
        to: beforeStarts[from + count] - kept,
        insert: next.slice(afterStarts[nextFrom], afterStarts[nextFrom + nextCount] - kept),
      }
    }),
  }
}

function lineStarts(text: string[]): number[] {
  const starts = [0]

  for (const line of text) {
    starts.push(starts[starts.length - 1] + line.length)
  }

  return starts
}
