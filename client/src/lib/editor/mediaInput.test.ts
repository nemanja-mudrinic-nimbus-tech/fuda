import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { markdownSource } from './markdownSource'
import { insertMedia, mediaInput, slashField } from './mediaInput'

function stateAt(doc: string) {
  const source = doc.replace('|', '')
  // CodeMirror counts a line break as one position
  const cursor = doc.replaceAll('\r\n', '\n').indexOf('|')

  return EditorState.create({
    doc: source,
    selection: { anchor: cursor },
    extensions: [...markdownSource(source), mediaInput({ addFiles() {}, pickFiles() {} })],
  })
}

function type(state: EditorState, text: string) {
  const from = state.selection.main.head

  return state.update({
    changes: { from, insert: text },
    selection: { anchor: from + text.length },
    userEvent: 'input.type',
  }).state
}

describe('typing /', () => {
  it.each(['|', 'some words |', 'line\n|', '- |'])('opens the list after %j', (doc) => {
    expect(type(stateAt(doc), '/').field(slashField)).not.toBeNull()
  })

  it.each(['word|', '```\n|\n```', '    |', 'a `code |` b'])('opens none after %j', (doc) => {
    expect(type(stateAt(doc), '/').field(slashField)).toBeNull()
  })

  it('closes the list and keeps the / when typing goes on', () => {
    const state = type(type(stateAt('|'), '/'), 'x')

    expect(state.field(slashField)).toBeNull()
    expect(state.sliceDoc()).toBe('/x')
  })
})

describe('inserting a file', () => {
  const insert = (doc: string, name: string, path = 'docs/board/tasks/epic/FU-1.md') =>
    insertMedia(stateAt(doc), { name, stem: 'shot' }, path, 'docs/board/media').state.sliceDoc()

  it('puts an image at the cursor with a path relative to the text', () => {
    expect(insert('see |here', 'a.webp')).toBe('see ![shot](../../media/a.webp)here')
    expect(insert('|', 'a.webp', 'docs/guide.md')).toBe('![shot](board/media/a.webp)\n')
  })

  it('puts a video link on a line of its own', () => {
    expect(insert('see |here', 'a.mp4')).toBe('see \n[shot](../../media/a.mp4)\nhere')
    expect(insert('- |', 'a.mp4')).toBe('- [shot](../../media/a.mp4)\n')
  })

  it('keeps the line breaks of a CRLF text', () => {
    expect(insert('one\r\n|', 'a.webp')).toBe('one\r\n![shot](../../media/a.webp)\r\n')
  })
})
