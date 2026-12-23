import {
  Annotation,
  type ChangeSpec,
  EditorState,
  type Extension,
  StateField,
  type Text,
  type Transaction,
} from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'

export const sessionText = Annotation.define<boolean>()

type Section = { heading: number; next?: number }

const activityHeading = '## activity'

function endsSection(line: string): boolean {
  return line.startsWith('# ') || line.startsWith('## ') || line === '#' || line === '##'
}

// the same section rules as activityBounds in api/internal/taskfiles/activity.go
function findActivity(doc: Text): Section | undefined {
  let heading: number | undefined
  let fenced = false

  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n)
    const trimmed = line.text.trim()

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      fenced = !fenced
    } else if (!fenced && heading === undefined) {
      if (trimmed.replace(/[ #]+$/, '').toLowerCase() === activityHeading) {
        heading = line.from
      }
    } else if (!fenced && heading !== undefined && endsSection(trimmed)) {
      return { heading, next: line.from }
    }
  }

  return heading === undefined ? undefined : { heading }
}

const section = StateField.define<Section | undefined>({
  create: (state) => findActivity(state.doc),
  update(value, tr) {
    if (tr.annotation(sessionText)) {
      return findActivity(tr.state.doc)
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

function allowedChanges(tr: Transaction, value: Section) {
  const { from, to } = lockedRange(value, tr.startState.doc.length)
  const changes: ChangeSpec[] = []
  let clipped = false

  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const atStart = value.heading === 0 && fromA === 0 && inserted.length > 0
    const breaksLine = inserted.lines > 1 && inserted.line(inserted.lines).length === 0
    const before = fromA <= from && (!atStart || breaksLine)
    const after = fromA >= to && value.next !== undefined
    const insert = before || after ? inserted : undefined

    if (fromA < from || before) {
      changes.push({ from: fromA, to: Math.max(fromA, Math.min(toA, from)), insert })
    }

    if (toA > to || after) {
      const start = Math.max(fromA, to)
      changes.push({ from: start, to: toA, insert: before ? undefined : inserted })
    }

    clipped ||=
      (toA > from && fromA < to) || (inserted.length > 0 && !before && !after && toA <= to)
  })

  return clipped ? changes : undefined
}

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

  const clipped = tr.docChanged ? allowedChanges(tr, value) : undefined

  if (clipped) {
    const changes = tr.startState.changes(clipped)

    if (changes.empty) {
      return []
    }

    return {
      changes,
      selection: tr.startState.selection.map(changes, 1),
      scrollIntoView: true,
      userEvent: 'input',
    }
  }

  if (tr.docChanged && joinsTheSection(tr, value)) {
    return []
  }

  const selection = visibleSelection(
    tr.state,
    tr.state.field(section)!,
    tr.startState.selection.main.head,
  )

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

export const hiddenActivity: Extension = [section, lock, hidden]
