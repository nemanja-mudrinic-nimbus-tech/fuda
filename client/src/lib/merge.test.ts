import { describe, expect, it } from 'vitest'
import { mergeText } from './merge'

const base =
  '# Guide\n\nSome text.\n\n| Task | Owner | typed\n|:--|--:|\n| T-1 | a |\n\nLast paragraph.\n'

describe('mergeText', () => {
  it('keeps both sides when they edited different lines', () => {
    const theirs = base.replace(' typed', '').replace('Last paragraph.', 'Last paragraph EXTERNAL.')
    const mine = base.replace('Some text.', 'Some text. MINE')

    expect(mergeText(base, theirs, mine)).toBe(
      '# Guide\n\nSome text. MINE\n\n| Task | Owner |\n|:--|--:|\n| T-1 | a |\n\nLast paragraph EXTERNAL.\n',
    )
  })

  it('refuses when both sides edited the same line differently', () => {
    expect(
      mergeText(base, base.replace('Some text.', 'Theirs.'), base.replace('Some text.', 'Mine.')),
    ).toBeUndefined()
  })

  it('accepts the same edit made on both sides', () => {
    const both = base.replace('Some text.', 'Same.')

    expect(mergeText(base, both, both)).toBe(both)
  })

  it('keeps CRLF line endings and a missing final newline', () => {
    const crlf = 'one\r\ntwo\r\nthree'

    expect(mergeText(crlf, crlf.replace('one', 'ONE'), crlf.replace('three', 'THREE'))).toBe(
      'ONE\r\ntwo\r\nTHREE',
    )
  })
})
