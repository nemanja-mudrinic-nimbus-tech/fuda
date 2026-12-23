import { EditorSelection, EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { changeBetween, continueList, lineSeparatorOf, markdownSource } from './markdownSource'

function pressEnter(doc: string, caret: number) {
  let state = EditorState.create({
    doc,
    selection: EditorSelection.cursor(caret),
    extensions: markdownSource(doc),
  })
  const handled = continueList({
    state,
    dispatch: (transaction) => {
      state = transaction.state
    },
  })

  return { handled, text: state.sliceDoc(), caret: state.selection.main.head }
}

describe('Enter in a list', () => {
  it('continues a bullet with the same marker and indent', () => {
    expect(pressEnter('* one\n    + two', 15)).toMatchObject({
      handled: true,
      text: '* one\n    + two\n    + ',
    })
  })

  it('counts up a numbered item and starts the next task unchecked', () => {
    expect(pressEnter('4) four', 7).text).toBe('4) four\n5) ')
    expect(pressEnter('- [x] done', 10).text).toBe('- [x] done\n- [ ] ')
  })

  it('carries the text after the caret to the new item', () => {
    expect(pressEnter('- onetwo', 5)).toMatchObject({ text: '- one\n- two', caret: 8 })
  })

  it('ends the list on an empty item', () => {
    expect(pressEnter('- one\n- ', 8)).toMatchObject({ handled: true, text: '- one\n', caret: 6 })
  })

  it('leaves Enter alone in plain text, before the marker and inside fenced code', () => {
    expect(pressEnter('plain', 5).handled).toBe(false)
    expect(pressEnter('- one', 1).handled).toBe(false)
    expect(pressEnter('```\n- not a list\n```', 17).handled).toBe(false)
  })

  it('keeps CRLF line endings', () => {
    const doc = '- one\r\n- two'

    expect(lineSeparatorOf(doc)).toBe('\r\n')
    expect(pressEnter(doc, doc.length - 1).text).toBe('- one\r\n- two\r\n- ')
  })

  it('splits at LF when the endings are mixed, so no two lines are glued', () => {
    expect(lineSeparatorOf('one\r\ntwo\nthree')).toBe('\n')
    expect(lineSeparatorOf('\none\r\n')).toBe('\n')
  })
})

describe('changeBetween', () => {
  it('limits the replaced range to what differs, so the caret outside it stays put', () => {
    expect(changeBetween('one\ntwo\nthree\n', 'one\nTWO\nthree\n')).toEqual({
      from: 4,
      to: 7,
      insert: 'TWO',
    })
  })

  it('handles an insertion, a deletion and no change', () => {
    expect(changeBetween('ab', 'abc')).toEqual({ from: 2, to: 2, insert: 'c' })
    expect(changeBetween('abc', 'ac')).toEqual({ from: 1, to: 2, insert: '' })
    expect(changeBetween('same', 'same')).toEqual({ from: 4, to: 4, insert: '' })
  })
})
