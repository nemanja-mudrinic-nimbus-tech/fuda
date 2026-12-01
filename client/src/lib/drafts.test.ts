import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { indexedDbDrafts, type Draft } from './drafts'

const draft: Draft = {
  board: '/github/acme/fuda-tasks',
  path: 'guide.md',
  base: '# Guide\n',
  baseVersion: 'sha-1',
  text: '# Guide\n\nMore.\n',
}

describe('the browser Draft store', () => {
  it('returns a stored Draft with the version it was edited from', async () => {
    const store = indexedDbDrafts(new IDBFactory())

    await store.put(draft)

    expect(await store.get(draft.board, draft.path)).toEqual(draft)
  })

  it('keeps one Draft per Board and Doc, the latest keystroke winning', async () => {
    const store = indexedDbDrafts(new IDBFactory())
    const other = { ...draft, board: '/local/notes', text: 'other board' }

    await store.put({ ...draft, text: 'a' })
    await store.put({ ...draft, text: 'ab' })
    await store.put(other)

    expect((await store.get(draft.board, draft.path))?.text).toBe('ab')
    expect((await store.get(other.board, other.path))?.text).toBe('other board')
  })

  it('survives a reload: a new connection to the same database sees the Draft', async () => {
    const factory = new IDBFactory()
    await indexedDbDrafts(factory).put(draft)

    expect(await indexedDbDrafts(factory).get(draft.board, draft.path)).toEqual(draft)
  })

  it('forgets a Draft once it is removed, and removing nothing is fine', async () => {
    const store = indexedDbDrafts(new IDBFactory())
    await store.put(draft)

    await store.remove(draft.board, draft.path)
    await store.remove(draft.board, 'never-edited.md')

    expect(await store.get(draft.board, draft.path)).toBeUndefined()
  })
})
