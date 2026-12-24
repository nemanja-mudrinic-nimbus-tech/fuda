import {
  Annotation,
  EditorState,
  type Extension,
  type StateCommand,
  StateField,
  type Text,
  Transaction,
} from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { forgetHistory, replaceText } from './markdownSource'

export const sessionText = Annotation.define<boolean>()

type Section = { heading: number; next?: number }

const activityHeading = '## activity'

function endsSection(line: string): boolean {
  return line.startsWith('# ') || line.startsWith('## ') || line === '#' || line === '##'
}

function isActivityHeading(line: string): boolean {
  return (
    line
      .trim()
      .replace(/[ #]+$/, '')
      .toLowerCase() === activityHeading
  )
}

// the same section rules as activityBounds in api/internal/taskfiles/activity.go
function findActivity(doc: Text, start = 1): Section | undefined {
  let heading: number | undefined
  let fenced = false

  for (let n = start; n <= doc.lines; n++) {
    const line = doc.line(n)
    const trimmed = line.text.trim()

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      fenced = !fenced
    } else if (!fenced && heading === undefined) {
      if (isActivityHeading(trimmed)) {
        heading = line.from
      }
    } else if (!fenced && heading !== undefined && endsSection(trimmed)) {
      return { heading, next: line.from }
    }
  }

  return heading === undefined ? undefined : { heading }
}

// The text may hold a fence the person has not closed yet, which must not unlock the section that
// is already locked.
function findActivityAgain(doc: Text, heading: number): Section | undefined {
  const line = doc.lineAt(heading)

  if (line.from === heading && isActivityHeading(line.text)) {
    return findActivity(doc, line.number)
  }

  const found = findActivity(doc)

  if (found) {
    return found
  }

  for (let n = doc.lines; n >= 1; n--) {
    if (isActivityHeading(doc.line(n).text)) {
      return findActivity(doc, n)
    }
  }
}

const section = StateField.define<Section | undefined>({
  create: (state) => findActivity(state.doc),
  update(value, tr) {
    if (tr.annotation(sessionText)) {
      return value
        ? findActivityAgain(tr.state.doc, tr.changes.mapPos(value.heading, 1))
        : findActivity(tr.state.doc)
    }

    if (!value || !tr.docChanged) {
      return value
    }

    return {
      heading: tr.changes.mapPos(value.heading, 1),
      next: value.next === undefined ? undefined : tr.changes.mapPos(value.next, -1),
    }
  },
})

// The locked range starts with the line break before the heading and ends with the one before the
// next section, so that no deletion can join other text to the section.
function lockedRange({ heading, next }: Section, length: number) {
  return { from: Math.max(0, heading - 1), to: next ?? length }
}

// the cursor cannot enter the section, so reaching its heading means taking all of it
function holdsSection(state: EditorState, value: Section) {
  const { from, to } = state.selection.main

  return from <= lockedRange(value, state.doc.length).from && to >= value.heading
}

// a copy that carried the section could be pasted or dropped back as editable text
const copyWithoutSection = EditorView.clipboardOutputFilter.of((text, state) => {
  const value = state.field(section)

  if (!value || !holdsSection(state, value)) {
    return text
  }

  const range = state.selection.main
  const { from, to } = lockedRange(value, state.doc.length)

  return state.sliceDoc(range.from, from) + state.sliceDoc(to, Math.max(to, range.to))
})

const keepSection = EditorState.changeFilter.of((tr) => {
  const value = tr.startState.field(section)

  if (!value || tr.annotation(sessionText)) {
    return true
  }

  const length = tr.startState.doc.length
  const { from, to } = lockedRange(value, length)
  let changes = 0
  let touched = false

  tr.changes.iterChangedRanges((fromA, toA) => {
    changes++
    touched ||= toA > from && fromA < to
  }, true)

  // the halves of a moved line only make sense together, so neither is kept
  if (changes > 1 && touched) {
    return false
  }

  // one past the end, so that nothing can be added after the last section
  return [from, value.next === undefined ? length + 1 : to]
})

function joinsTheSection(tr: Transaction, { next }: Section): boolean {
  if (next === undefined) {
    return false
  }

  const position = tr.changes.mapPos(next, -1)
  const line = tr.newDoc.lineAt(position)
  const startsSection = line.from === position && endsSection(line.text.trim())

  return !startsSection && tr.newDoc.sliceString(position).trim() !== ''
}

function visibleSelection(state: EditorState, value: Section, previousHead: number) {
  const { from } = lockedRange(value, state.doc.length)
  const next = value.next !== undefined && value.next < state.doc.length ? value.next : undefined
  let moved = false
  const visible = (position: number) => {
    if (position <= from || (next !== undefined && position >= next)) {
      return position
    }

    moved = true

    return next !== undefined && previousHead < position ? next : from
  }
  const { anchor, head } = state.selection.main
  const selection = { anchor: visible(anchor), head: visible(head) }

  return moved ? selection : undefined
}

const lock = EditorState.transactionFilter.of((tr) => {
  const value = tr.startState.field(section)

  if (!value || tr.annotation(sessionText) || (!tr.docChanged && !tr.selection)) {
    return tr
  }

  if (tr.docChanged && joinsTheSection(tr, value)) {
    return []
  }

  // copying the selected lines would duplicate the section
  if (tr.isUserEvent('input.copyline') && holdsSection(tr.startState, value)) {
    return []
  }

  const changed = tr.state.field(section)!

  // only text typed at the very start can share a line with the heading
  if (changed.heading !== tr.newDoc.lineAt(changed.heading).from) {
    return [
      tr,
      { changes: { from: changed.heading, insert: tr.startState.lineBreak }, sequential: true },
    ]
  }

  const selection = visibleSelection(tr.state, changed, tr.startState.selection.main.head)

  return selection ? [tr, { selection, sequential: true }] : tr
})

function hiddenRanges(state: EditorState) {
  const value = state.field(section)

  if (!value) {
    return Decoration.none
  }

  const { heading, next } = value
  const length = state.doc.length
  const end = next !== undefined && next < length ? next - 1 : length

  return end > heading
    ? Decoration.set(Decoration.replace({ block: true }).range(heading, end))
    : Decoration.none
}

const hidden = StateField.define({
  create: hiddenRanges,
  update: (value, tr) => (tr.docChanged ? hiddenRanges(tr.state) : value),
  provide: (field) => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of((view) => view.state.field(field)),
  ],
})

export const hiddenActivity: Extension = [section, keepSection, lock, hidden, copyWithoutSection]

export function loadSessionText(text: string): StateCommand {
  return (target) => {
    const separator = target.state.lineBreak
    target.dispatch(
      target.state.update({
        ...replaceText(target.state, text),
        annotations: [sessionText.of(true), Transaction.addToHistory.of(false)],
      }),
    )

    // undo skips the lock, and after a new separator the earlier edits no longer fit the lines
    if (target.state.lineBreak !== separator) {
      forgetHistory(target)
    }

    return true
  }
}
