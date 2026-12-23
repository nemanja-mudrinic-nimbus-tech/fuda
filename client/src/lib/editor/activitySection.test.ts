import { EditorState, type TransactionSpec } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { hiddenActivity, sessionText } from './activitySection'

const activity = '## Activity\n\n- one'
const last = `Intro\n\n${activity}\n`
const middle = `Intro\n\n${activity}\n\n## Notes\n\nmore\n`

function editor(doc: string) {
  return EditorState.create({ doc, extensions: hiddenActivity })
}

function after(doc: string, ...specs: TransactionSpec[]): string {
  return specs.reduce((state, spec) => state.update(spec).state, editor(doc)).doc.toString()
}

const at = (doc: string, text: string) => doc.indexOf(text)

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

  it('ignores a heading inside a code fence', () => {
    const doc = '```\n## Activity\n```\n'

    expect(after(doc, { changes: { from: at(doc, '## Activity'), insert: 'x' } })).toContain(
      'x## Activity',
    )
  })
})
