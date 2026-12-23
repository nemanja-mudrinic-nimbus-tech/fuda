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
  const { anchor, head } = state.selection.main

  // the lines held so far were split at the other separator, so none of them can be kept
  if (separator !== state.lineBreak) {
    const samePlace = (position: number) => {
      const line = state.doc.lineAt(position)
      const nextLine = next.line(Math.min(line.number, next.lines))

      return nextLine.from + Math.min(position - line.from, nextLine.length)
    }

    return {
      changes: { from: 0, to: state.doc.length, insert: next },
      selection: { anchor: samePlace(anchor), head: samePlace(head) },
      effects: lineSeparator.reconfigure(EditorState.lineSeparator.of(separator)),
    }
  }

  // compared as CodeMirror counts them: a CRLF line break is one position, not two
  const before = lines(state.doc.toString())
  const after = lines(next.toString())
  const beforeStarts = lineStarts(before)
  const afterStarts = lineStarts(after)

  // one change per group of lines, so that the caret and the undo history stay on the lines between
  const changes = state.changes(
    diffIndices(before, after).map(({ buffer1, buffer2 }) => {
      const [first, count] = buffer1
      const [nextFirst, nextCount] = buffer2
      const from = beforeStarts[first]
      const nextFrom = afterStarts[nextFirst]
      // only the middle is replaced, so the caret stays in a changed line, and a line break both
      // sides end with stays, so that undo cannot type between it and a heading
      const { start, end } = commonEnds(
        before.slice(first, first + count).join(''),
        after.slice(nextFirst, nextFirst + nextCount).join(''),
      )

      return {
        from: from + start,
        to: beforeStarts[first + count] - end,
        insert: next.slice(nextFrom + start, afterStarts[nextFirst + nextCount] - end),
      }
    }),
  )

  // mapped on the same side, the two ends of a selection cannot cross
  return { changes, selection: { anchor: changes.mapPos(anchor), head: changes.mapPos(head) } }
}

function commonEnds(before: string, after: string) {
  const shorter = Math.min(before.length, after.length)
  let start = 0
  let end = 0

  while (start < shorter && before[start] === after[start]) {
    start++
  }

  while (
    end < shorter - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++
  }

  return { start, end }
}

function lineStarts(text: string[]): number[] {
  const starts = [0]

  for (const line of text) {
    starts.push(starts[starts.length - 1] + line.length)
  }

  return starts
}
