import { copyLineDown, copyLineUp, moveLineDown, moveLineUp, undo } from '@codemirror/commands'
import { type Command, EditorView } from '@codemirror/view'
import { EditorState, type Transaction, type TransactionSpec } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { hiddenActivity, loadSessionText, sessionText } from './activitySection'
import { forgetHistory, markdownSource, replaceText } from './markdownSource'

const activity = '## Activity\n\n- one'
const last = `Intro\n\n${activity}\n`
const middle = `Intro\n\n${activity}\n\n## Notes\n\nmore\n`

function editor(doc: string) {
  return EditorState.create({ doc, extensions: hiddenActivity })
}

function after(doc: string, ...specs: TransactionSpec[]): string {
  return specs.reduce((state, spec) => state.update(spec).state, editor(doc)).doc.toString()
}

function editorFor(doc: string) {
  return EditorState.create({ doc, extensions: [markdownSource(doc), hiddenActivity] })
}

const at = (doc: string, text: string) => doc.indexOf(text)

function run(command: Command, doc: string, cursor: number): string {
  let state = editor(doc).update({ selection: { anchor: cursor } }).state
  const dispatch = (tr: Transaction) => {
    state = tr.state
  }
  command({ state, dispatch } as unknown as Parameters<Command>[0])

  return state.doc.toString()
}

function fromSession(state: EditorState, from: number, to: number, insert: string) {
  return state.update({ changes: { from, to, insert }, annotations: sessionText.of(true) }).state
}

function copied(state: EditorState): string {
  const { from, to } = state.selection.main

  return state
    .facet(EditorView.clipboardOutputFilter)
    .reduce((text, filter) => filter(text, state), state.sliceDoc(from, to))
}

// what loadSessionText and the commands need of an EditorView
function openView(doc: string) {
  const view = {
    state: editorFor(doc),
    dispatch(tr: Transaction) {
      view.state = tr.state
    },
  }

  return view
}

function type(view: ReturnType<typeof openView>, from: number, text: string) {
  view.dispatch(
    view.state.update({
      changes: { from, insert: text },
      selection: { anchor: from + text.length },
      userEvent: 'input.type',
    }),
  )
}

function deleteText(view: ReturnType<typeof openView>, text: string) {
  const from = view.state.doc.toString().indexOf(text)
  view.dispatch(
    view.state.update({ changes: { from, to: from + text.length }, userEvent: 'delete' }),
  )
}

const sections = (text: string) => text.split('## Activity').length - 1

describe('the locked Activity section', () => {
  it('lets text be typed just before it, on the line above the heading', () => {
    const from = at(last, '## Activity') - 1

    expect(after(last, { changes: { from, insert: 'typed' } })).toBe(`Intro\ntyped\n${activity}\n`)
  })

  it.each([last, middle])('survives select all and delete', (doc) => {
    const result = after(doc, { changes: { from: 0, to: doc.length } })

    expect(result.startsWith(`\n${activity}\n`)).toBe(true)
    expect(result).not.toContain('Intro')
    expect(result).not.toContain('Notes')
  })

  it('keeps the section when all the text is replaced', () => {
    expect(after(middle, { changes: { from: 0, to: middle.length, insert: 'new' } })).toBe(
      `new\n${activity}\n\n`,
    )
  })

  it('cannot be joined to the text above by deleting forwards, or below by deleting backwards', () => {
    const heading = at(middle, '## Activity')
    const next = at(middle, '## Notes')

    expect(after(middle, { changes: { from: heading - 1, to: heading } })).toBe(middle)
    expect(after(middle, { changes: { from: next - 1, to: next } })).toBe(middle)
  })

  it('takes nothing typed after it when it is the last section', () => {
    expect(after(last, { changes: { from: last.length, insert: 'x' } })).toBe(last)
  })

  it('takes nothing typed at the start of the following heading', () => {
    const next = at(middle, '## Notes')

    expect(after(middle, { changes: { from: next, insert: 'x' } })).toBe(middle)
    expect(after(middle, { changes: { from: next, insert: '\n' } })).toBe(middle)
    expect(after(middle, { changes: { from: next + 3, insert: 'My ' } })).toContain('\n## My Notes')
  })

  it('leaves the sections after it editable', () => {
    const from = at(middle, 'more')

    expect(after(middle, { changes: { from, to: from + 4, insert: 'less' } })).toContain(
      `${activity}\n\n## Notes\n\nless\n`,
    )
  })

  it('keeps the cursor out of it', () => {
    const state = editor(last).update({ selection: { anchor: last.length } }).state

    expect(state.selection.main.head).toBe(at(last, '## Activity') - 1)
  })

  it('lets the session replace the whole text, and locks the section it finds there', () => {
    const grown = `Intro\n\n${activity}\n- two\n`
    const state = editor(last).update({
      changes: { from: 0, to: last.length, insert: grown },
      annotations: sessionText.of(true),
    }).state

    expect(state.doc.toString()).toBe(grown)
    expect(state.update({ changes: { from: at(grown, '- two'), insert: 'x' } }).state.doc).toEqual(
      state.doc,
    )
  })

  it('is not moved into by moving the line above it down', () => {
    const doc = `Intro\nlast line\n${activity}\n`

    expect(run(moveLineDown, doc, at(doc, 'last line'))).toBe(doc)
  })

  it('is not moved into by moving the heading after it up', () => {
    expect(run(moveLineUp, middle, at(middle, '## Notes'))).toBe(middle)
  })

  it('puts text typed before a heading that starts the text on its own line', () => {
    const doc = `${activity}\n`
    const state = editor(doc).update({
      changes: { from: 0, insert: 'x' },
      selection: { anchor: 1 },
    }).state

    expect(state.doc.toString()).toBe(`x\n${doc}`)
    expect(state.selection.main.head).toBe(1)
  })

  type Push = (doc: string) => [from: number, to: number, insert: string]

  it.each<[string, Push]>([
    ['only the section changed', (doc) => [doc.length, doc.length, '- two\n']],
    ['the text above changed too', (doc) => [0, doc.length, `${doc.replace('In', 'Out')}- two\n`]],
  ])('stays locked through an unclosed fence when %s', (_, push) => {
    let state = editor(last).update({ changes: { from: 0, insert: '```\n' } }).state
    state = fromSession(state, ...push(state.doc.toString()))
    state = state.update({
      changes: { from: at(state.doc.toString(), '## Activity') - 1, insert: '```' },
    }).state
    state = state.update({ changes: { from: 0, to: state.doc.length } }).state

    expect(state.doc.toString()).toBe(`\n${activity}\n- two\n`)
  })

  it.each([last, middle])('is not doubled by cutting all the text and pasting it', (doc) => {
    let state = editor(doc).update({ selection: { anchor: 0, head: doc.length } }).state
    const clipboard = copied(state)
    const { from, to } = state.selection.main
    state = state.update({ changes: { from, to }, userEvent: 'delete.cut' }).state
    state = state.update(state.replaceSelection(state.toText(clipboard))).state

    expect(sections(clipboard)).toBe(0)
    expect(sections(state.doc.toString())).toBe(1)
    expect(state.doc.toString()).toContain('Intro')
  })

  it.each([copyLineDown, copyLineUp])(
    'is not doubled by copying the lines around it',
    (command) => {
      let state = editor(middle).update({ selection: { anchor: 0, head: middle.length } }).state
      command({
        state,
        dispatch: (tr: Transaction) => {
          state = tr.state
        },
      } as unknown as Parameters<Command>[0])

      expect(state.doc.toString()).toBe(middle)
    },
  )

  it('is not copied from a text that starts with its heading', () => {
    expect(copied(editor(`${activity}\n`))).toBe('')
  })

  it.each([
    ['from the start', (text: string) => editorFor(text)],
    [
      'after a refresh of an editor opened with CRLF',
      (text: string) => {
        const state = editorFor('Intro\r\n\r\ntext\r\n')

        return state.update({ ...replaceText(state, text), annotations: sessionText.of(true) })
          .state
      },
    ],
  ])('is locked in a text with mixed line endings %s', (_, open) => {
    const text = `Intro\r\n\r\ntext\r\n\n${activity}\n`
    const state = open(text)

    expect(state.sliceDoc()).toBe(text)

    const emptied = state.update({ changes: { from: 0, to: state.doc.length } }).state

    expect(emptied.sliceDoc()).toBe(`\n${activity}\n`)
  })

  it('ignores a heading inside a code fence', () => {
    const doc = '```\n## Activity\n```\n'

    expect(after(doc, { changes: { from: at(doc, '## Activity'), insert: 'x' } })).toContain(
      'x## Activity',
    )
  })

  it('puts each key typed before a heading that starts a CRLF text on the line above it', () => {
    const doc = '## Activity\r\n\r\n- a\r\n'
    const view = openView(doc)

    for (const key of 'xyz') {
      type(view, view.state.selection.main.head, key)
    }

    expect(view.state.sliceDoc()).toBe(`xyz\r\n${doc}`)
  })
})

describe('a text the session loads', () => {
  const before = '- [ ] one\n\nPara here\n\n## Activity\n\n- a\n'
  const pushed = (text: string) => `${text.replace('[ ]', '[x]')}- b\n`

  it('keeps the caret where the person is typing', () => {
    const view = openView(before)
    type(view, at(before, ' here'), ' typed')
    const caret = view.state.selection.main.head

    loadSessionText(pushed(view.state.sliceDoc()))(view)

    expect(view.state.selection.main.head).toBe(caret)
  })

  it('keeps the caret on a line the push changed', () => {
    const view = openView('Intro\n\n- [ ] check the login\n\n## Activity\n\n- a\n')
    const caret = at(view.state.sliceDoc(), 'login')
    view.dispatch(view.state.update({ selection: { anchor: caret } }))

    loadSessionText(pushed(view.state.sliceDoc()))(view)

    expect(view.state.selection.main.head).toBe(caret)
  })

  it.each([
    ['a changed line', pushed],
    ['changed line endings', (text: string) => pushed(text).replaceAll('\n', '\r\n')],
  ])('keeps a selection on the same words after %s', (_, push) => {
    const view = openView('Intro\n\n- [ ] check the login\n\n## Activity\n\n- a\n')
    const from = at(view.state.sliceDoc(), 'check')
    view.dispatch(view.state.update({ selection: { anchor: from, head: from + 'check'.length } }))

    loadSessionText(push(view.state.sliceDoc()))(view)

    const selection = view.state.selection.main
    expect(view.state.sliceDoc(selection.from, selection.to)).toBe('check')
    view.dispatch(view.state.update(view.state.replaceSelection('test')))
    expect(view.state.sliceDoc()).toContain('- [x] test the login')
  })

  it('leaves the section alone when an edit made before it is undone', () => {
    const view = openView(before)
    deleteText(view, ' here')

    loadSessionText(pushed(view.state.sliceDoc()))(view)
    undo(view)

    expect(view.state.sliceDoc()).toBe(pushed(before))
  })

  it('keeps the heading whole when undoing on a line above it that was rewritten', () => {
    const doc = 'Para\n## Activity\n\n- a\n'
    const view = openView(doc)
    deleteText(view, 'ra')
    const loaded = view.state.sliceDoc().replace('Pa', 'Agent')

    loadSessionText(loaded)(view)
    undo(view)

    expect(view.state.sliceDoc()).toContain('\n## Activity\n')
  })

  it('forgets the earlier edits when the line endings change', () => {
    const view = openView(before.replaceAll('\n', '\r\n'))
    deleteText(view, ' here')
    const loaded = `${view.state.sliceDoc()}- b\n`

    loadSessionText(loaded)(view)
    undo(view)

    expect(view.state.sliceDoc()).toBe(loaded)
  })

  it('does not type a discarded deletion a second time on undo', () => {
    const view = openView(before)
    deleteText(view, ' here')

    loadSessionText(before)(view)
    forgetHistory(view)
    undo(view)

    expect(view.state.sliceDoc()).toBe(before)
  })
})
