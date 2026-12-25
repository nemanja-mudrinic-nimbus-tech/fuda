import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type DocSource } from './api'
import { DocSession } from './docSession'
import type { Draft, DraftFile, DraftStore } from './drafts'
import { missingMedia, noLinks } from './markdown'

const board = '/github/acme/fuda-tasks'
const path = 'guide.md'
const original: DocSource = { content: 'one\ntwo\nthree\n', version: 'v1' }

type MemoryDrafts = {
  store: DraftStore
  files: Map<string, DraftFile>
  current: () => Draft | undefined
}

function memoryDrafts(initial?: Draft): MemoryDrafts {
  const stored = new Map<string, Draft>()
  const keyOf = (b: string, p: string) => `${b}\n${p}`

  if (initial) {
    stored.set(keyOf(initial.board, initial.path), initial)
  }

  const files = new Map<string, DraftFile>()
  const store: DraftStore = {
    get: async (b, p) => stored.get(keyOf(b, p)),
    put: async (draft) => void stored.set(keyOf(draft.board, draft.path), draft),
    remove: async (b, p) => void stored.delete(keyOf(b, p)),
    files: async () => [...files.values()],
    putFile: async (file) => void files.set(file.name, file),
    removeFile: async (_b, _p, name) => void files.delete(name),
  }

  return { store, files, current: () => stored.get(keyOf(board, path)) }
}

type Harness = {
  session: DocSession
  drafts: { current: () => Draft | undefined }
  saves: { content: string; version: string }[]
}

function harness(
  options: {
    mode?: 'draft' | 'autosave'
    draft?: Draft
    save?: (content: string, version: string) => Promise<{ version: string }>
    loadSource?: () => Promise<DocSource>
  } = {},
) {
  const drafts = memoryDrafts(options.draft)
  const saves: { content: string; version: string }[] = []
  let versions = 1
  const save =
    options.save ??
    (async (content: string, version: string) => {
      saves.push({ content, version })
      versions += 1

      return { version: `v${versions}` }
    })
  const session = new DocSession({
    noun: 'doc',
    mode: options.mode ?? 'draft',
    board,
    path,
    source: original,
    draft: options.draft,
    drafts: drafts.store,
    save,
    loadSource: options.loadSource ?? (async () => original),
  })

  return { session, drafts, saves }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('editing a Doc on a git Backend', () => {
  it('shows unsaved edits and keeps them as a Draft with the version they were edited from', async () => {
    const { session, drafts } = harness()

    session.edit('one\ntwo!\nthree\n')
    await settle()

    expect(session.snapshot).toMatchObject({ saveState: 'unsaved', dirty: true })
    expect(drafts.current()).toEqual({
      board,
      path,
      base: original.content,
      baseVersion: 'v1',
      text: 'one\ntwo!\nthree\n',
    })
  })

  it('is clean again, with no Draft, when the text goes back to the Board version', async () => {
    const { session, drafts } = harness()

    session.edit('changed')
    session.edit(original.content)
    await settle()

    expect(session.snapshot).toMatchObject({ saveState: 'clean', dirty: false })
    expect(drafts.current()).toBeUndefined()
  })

  it('goes saving, then saved, removes the Draft, and fades to clean after a few seconds', async () => {
    const { session, drafts, saves } = harness()
    session.edit('one\ntwo!\nthree\n')

    const saving = session.save()

    expect(session.snapshot.saveState).toBe('saving')
    await saving
    expect(session.snapshot).toMatchObject({ saveState: 'saved', dirty: false })
    expect(saves).toEqual([{ content: 'one\ntwo!\nthree\n', version: 'v1' }])
    expect(drafts.current()).toBeUndefined()

    await vi.advanceTimersByTimeAsync(5_000)
    expect(session.snapshot.saveState).toBe('clean')
  })

  it('saves again from the version the first Save returned, without fetching the source', async () => {
    const loadSource = vi.fn(async () => original)
    const { session, saves } = harness({ loadSource })

    session.edit('first')
    await session.save()
    session.edit('second')
    await session.save()

    expect(saves.map((s) => s.version)).toEqual(['v1', 'v2'])
    expect(loadSource).not.toHaveBeenCalled()
  })

  it('keeps text typed while a Save is in flight as unsaved edits on top of the saved version', async () => {
    let release = () => {}
    const { session, drafts } = harness({
      save: () =>
        new Promise((resolve) => {
          release = () => resolve({ version: 'v2' })
        }),
    })
    session.edit('first')
    const saving = session.save()

    session.edit('first and more')
    release()
    await saving
    await settle()

    expect(session.snapshot).toMatchObject({
      saveState: 'unsaved',
      dirty: true,
      text: 'first and more',
    })
    expect(drafts.current()).toMatchObject({
      base: 'first',
      baseVersion: 'v2',
      text: 'first and more',
    })
  })

  it('fails red and keeps the Draft when the Save is refused, and a retry can succeed', async () => {
    let refuse = true
    const { session, drafts } = harness({
      save: async () => {
        if (refuse) {
          throw new ApiError(403, 'main is protected; allow fuda to push to it directly')
        }

        return { version: 'v2' }
      },
    })
    session.edit('mine')
    await session.save()

    expect(session.snapshot).toMatchObject({
      saveState: 'failed',
      failure: 'main is protected; allow fuda to push to it directly',
      text: 'mine',
    })
    expect(drafts.current()?.text).toBe('mine')

    refuse = false
    await session.save()
    expect(session.snapshot.saveState).toBe('saved')
    expect(drafts.current()).toBeUndefined()
  })

  it('says the login expired on a 401, keeping the Draft', async () => {
    const { session, drafts } = harness({
      save: async () => {
        throw new ApiError(401, 'login required')
      },
    })
    session.edit('mine')
    await session.save()

    expect(session.snapshot.failure).toMatch(/login expired/i)
    expect(drafts.current()?.text).toBe('mine')
  })

  it('discards back to the Board version and removes the Draft', async () => {
    const { session, drafts } = harness()
    session.edit('mine')
    const revision = session.snapshot.revision

    session.discard()
    await settle()

    expect(session.snapshot).toMatchObject({
      text: original.content,
      saveState: 'clean',
      dirty: false,
    })
    expect(session.snapshot.revision).toBeGreaterThan(revision)
    expect(session.snapshot.discards).toBe(1)
    expect(drafts.current()).toBeUndefined()
  })

  it('opens a stored Draft with its unsaved state, based on the version it was edited from', async () => {
    const draft: Draft = {
      board,
      path,
      base: original.content,
      baseVersion: 'v1',
      text: 'unsent words',
    }
    const { session, saves } = harness({ draft })

    expect(session.snapshot).toMatchObject({
      text: 'unsent words',
      saveState: 'unsaved',
      dirty: true,
    })

    await session.save()
    expect(saves).toEqual([{ content: 'unsent words', version: 'v1' }])
  })

  it('drops a stored Draft that holds no edits', async () => {
    const draft: Draft = {
      board,
      path,
      base: original.content,
      baseVersion: 'v1',
      text: original.content,
    }
    const { session, drafts } = harness({ draft })
    await settle()

    expect(session.snapshot).toMatchObject({ text: original.content, saveState: 'clean' })
    expect(drafts.current()).toBeUndefined()
  })

  it('opens a Draft whose Save failed as failed, with the reason', async () => {
    const draft: Draft = {
      board,
      path,
      base: original.content,
      baseVersion: 'v1',
      text: 'unsent words',
      failure: 'main is protected; allow fuda to push to it directly',
    }
    const { session } = harness({ draft })

    expect(session.snapshot).toMatchObject({
      text: 'unsent words',
      saveState: 'failed',
      failure: 'main is protected; allow fuda to push to it directly',
      dirty: true,
    })
  })

  it('remembers a refused Save in the Draft, so a reload shows it red again', async () => {
    const { session, drafts } = harness({
      save: async () => {
        throw new ApiError(403, 'main is protected; allow fuda to push to it directly')
      },
    })
    session.edit('mine')

    await session.save()

    expect(drafts.current()).toMatchObject({
      text: 'mine',
      failure: 'main is protected; allow fuda to push to it directly',
    })

    session.edit('mine, rewritten')
    await settle()
    expect(drafts.current()?.failure).toBeUndefined()
  })
})

describe('a Conflict', () => {
  const conflict = () => new ApiError(409, 'Ben changed this document since you started editing.')

  it('merges cleanly with the Board version, then lets the person Save again', async () => {
    const theirs: DocSource = { content: 'ONE\ntwo\nthree\n', version: 'v9' }
    const saves: { content: string; version: string }[] = []
    let refuse = true
    const { session, drafts } = harness({
      loadSource: async () => theirs,
      save: async (content, version) => {
        if (refuse) {
          throw conflict()
        }

        saves.push({ content, version })

        return { version: 'v10' }
      },
    })
    session.edit('one\ntwo\nTHREE\n')
    const revision = session.snapshot.revision

    await session.save()

    expect(session.snapshot).toMatchObject({
      text: 'ONE\ntwo\nTHREE\n',
      saveState: 'unsaved',
      dirty: true,
    })
    expect(session.snapshot.conflict).toBeUndefined()
    expect(session.snapshot.revision).toBeGreaterThan(revision)
    expect(drafts.current()).toMatchObject({ baseVersion: 'v9', base: theirs.content })

    refuse = false
    await session.save()
    expect(saves).toEqual([{ content: 'ONE\ntwo\nTHREE\n', version: 'v9' }])
    expect(session.snapshot.saveState).toBe('saved')
  })

  it('keeps the Draft, shows the Board version and hands over the text to copy when the merge is not clean', async () => {
    const theirs: DocSource = { content: 'one\nBEN\nthree\n', version: 'v9' }
    const { session, drafts } = harness({
      loadSource: async () => theirs,
      save: async () => {
        throw conflict()
      },
    })
    session.edit('one\nmine\nthree\n')

    await session.save()

    expect(session.snapshot).toMatchObject({
      saveState: 'failed',
      text: theirs.content,
      conflict: { mine: 'one\nmine\nthree\n' },
    })
    expect(session.snapshot.failure).toContain('Ben changed this document')
    expect(drafts.current()).toMatchObject({
      text: 'one\nmine\nthree\n',
      base: original.content,
      baseVersion: 'v1',
    })
    expect(drafts.current()?.failure).toContain('Ben changed this document')

    session.edit('typing over the Board version')
    await settle()
    expect(session.snapshot.text).toBe(theirs.content)
    expect(drafts.current()?.text).toBe('one\nmine\nthree\n')
  })

  it('removes the kept Draft when the person takes the Board version', async () => {
    const theirs: DocSource = { content: 'one\nBEN\nthree\n', version: 'v9' }
    const { session, drafts } = harness({
      loadSource: async () => theirs,
      save: async () => {
        throw conflict()
      },
    })
    session.edit('one\nmine\nthree\n')
    await session.save()

    session.discard()
    await settle()

    expect(session.snapshot).toMatchObject({
      text: theirs.content,
      saveState: 'clean',
      conflict: undefined,
    })
    expect(drafts.current()).toBeUndefined()
  })

  it('fails red when the Board version cannot be fetched after a refused Save', async () => {
    const { session, drafts } = harness({
      loadSource: async () => {
        throw new ApiError(500, 'internal error')
      },
      save: async () => {
        throw conflict()
      },
    })
    session.edit('mine')

    await session.save()

    expect(session.snapshot).toMatchObject({ saveState: 'failed', text: 'mine' })
    expect(drafts.current()?.text).toBe('mine')
  })
})

describe('editing a Doc on a Local Board', () => {
  const writes = (h: Harness) => h.saves.map((s) => s.content)

  it('writes the file about 500 ms after typing stops, and keeps no Draft', async () => {
    const h = harness({ mode: 'autosave' })

    h.session.edit('a')
    await vi.advanceTimersByTimeAsync(300)
    h.session.edit('ab')
    await vi.advanceTimersByTimeAsync(300)
    expect(writes(h)).toEqual([])
    expect(h.session.snapshot.saveState).toBe('unsaved')

    await vi.advanceTimersByTimeAsync(300)

    expect(writes(h)).toEqual(['ab'])
    expect(h.session.snapshot.saveState).toBe('saved')
    expect(h.drafts.current()).toBeUndefined()
  })

  it('writes at once on blur', async () => {
    const h = harness({ mode: 'autosave' })
    h.session.edit('typed')

    await h.session.save()

    expect(writes(h)).toEqual(['typed'])
  })

  it('writes the text typed during a write once that write is done', async () => {
    let release = () => {}
    const sent: string[] = []
    const h = harness({
      mode: 'autosave',
      save: (content) =>
        new Promise((resolve) => {
          sent.push(content)
          release = () => resolve({ version: `v${sent.length + 1}` })
        }),
    })
    h.session.edit('a')
    const first = h.session.save()
    h.session.edit('ab')
    release()
    await first
    await vi.advanceTimersByTimeAsync(600)
    release()
    await settle()

    expect(sent).toEqual(['a', 'ab'])
  })

  it('merges a file changed on disk and writes the merge without a button press', async () => {
    const theirs: DocSource = { content: 'ONE\ntwo\nthree\n', version: 'disk-2' }
    const sent: { content: string; version: string }[] = []
    const h = harness({
      mode: 'autosave',
      loadSource: async () => theirs,
      save: async (content, version) => {
        sent.push({ content, version })

        if (version === 'v1') {
          throw new ApiError(409, 'This document changed on disk.')
        }

        return { version: 'disk-3' }
      },
    })
    h.session.edit('one\ntwo\nTHREE\n')

    await h.session.save()
    await vi.advanceTimersByTimeAsync(600)

    expect(sent).toEqual([
      { content: 'one\ntwo\nTHREE\n', version: 'v1' },
      { content: 'ONE\ntwo\nTHREE\n', version: 'disk-2' },
    ])
    expect(h.session.snapshot.saveState).toBe('saved')
  })

  it('reloads the file on disk and keeps the text to copy when the edits collide', async () => {
    const theirs: DocSource = { content: 'one\nDISK\nthree\n', version: 'disk-2' }
    const h = harness({
      mode: 'autosave',
      loadSource: async () => theirs,
      save: async () => {
        throw new ApiError(409, 'This document changed on disk.')
      },
    })
    h.session.edit('one\nmine\nthree\n')

    await h.session.save()

    expect(h.session.snapshot).toMatchObject({
      saveState: 'failed',
      text: theirs.content,
      conflict: { mine: 'one\nmine\nthree\n' },
    })
    expect(h.drafts.current()).toBeUndefined()
  })
})

describe('following the Board', () => {
  const ben: DocSource = { content: 'one\ntwo\nthree\nBEN\n', version: 'v9' }
  const overlapping: DocSource = { content: 'BEN\ntwo\nthree\n', version: 'v9' }

  it('replaces unedited text and saves from the new version', async () => {
    const { session, drafts, saves } = harness({ loadSource: async () => ben })

    await session.refresh()

    expect(session.snapshot).toMatchObject({ text: ben.content, saveState: 'clean', dirty: false })
    expect(session.snapshot.revision).toBe(1)
    expect(drafts.current()).toBeUndefined()
    session.edit('next')
    await session.save()
    expect(saves).toEqual([{ content: 'next', version: 'v9' }])
  })

  it('merges into unsaved text when the two do not overlap', async () => {
    const { session, drafts } = harness({ loadSource: async () => ben })
    session.edit('ONE\ntwo\nthree\n')

    await session.refresh()

    expect(session.snapshot).toMatchObject({ text: 'ONE\ntwo\nthree\nBEN\n', dirty: true })
    expect(drafts.current()).toMatchObject({ base: ben.content, baseVersion: 'v9' })
  })

  it('leaves the text and its base alone when they overlap, until the edit is discarded', async () => {
    const { session, drafts } = harness({ loadSource: async () => overlapping })
    session.edit('mine\ntwo\nthree\n')
    await session.refresh()

    expect(session.snapshot).toMatchObject({ text: 'mine\ntwo\nthree\n', revision: 0 })
    expect(drafts.current()).toMatchObject({ baseVersion: 'v1' })

    session.discard()
    await settle()
    expect(session.snapshot).toMatchObject({ text: overlapping.content, saveState: 'clean' })
  })

  it('takes a version it left alone once the edit is typed away', async () => {
    const { session } = harness({ loadSource: async () => overlapping })
    session.edit('mine\ntwo\nthree\n')
    await session.refresh()

    session.edit(original.content)
    await settle()

    expect(session.snapshot).toMatchObject({ text: overlapping.content, dirty: false })
  })

  it('asks again when the new version fails to load', async () => {
    const loadSource = vi
      .fn(async () => ben)
      .mockRejectedValueOnce(new ApiError(502, 'GitHub is unreachable.'))
    const { session } = harness({ loadSource })
    await session.refresh()

    await vi.advanceTimersByTimeAsync(5_000)

    expect(session.snapshot).toMatchObject({ text: ben.content, saveState: 'clean' })
  })

  it('does nothing during a Save', async () => {
    const loadSource = vi.fn(async () => ben)
    const { session } = harness({ loadSource, save: () => new Promise(() => {}) })
    session.edit('mine')
    void session.save()

    await session.refresh()

    expect(loadSource).not.toHaveBeenCalled()
    expect(session.snapshot).toMatchObject({ text: 'mine', saveState: 'saving' })
  })

  it('takes a version announced during a Save that fails once the edit is discarded', async () => {
    let fail: (error: Error) => void = () => {}
    const { session } = harness({
      loadSource: async () => ben,
      save: () => new Promise((_, reject) => (fail = reject)),
    })
    session.edit('mine')
    const saving = session.save()
    await session.refresh()
    fail(new TypeError('Failed to fetch'))
    await saving

    session.discard()
    await settle()

    expect(session.snapshot).toMatchObject({ text: ben.content, saveState: 'clean' })
  })

  it('takes a version that arrives during a Save once the Save succeeds', async () => {
    const { session } = harness({ loadSource: async () => ben })
    session.edit('mine')
    const saving = session.save()
    session.follow(ben)

    await saving
    await settle()

    expect(session.snapshot).toMatchObject({ text: ben.content, saveState: 'clean' })
  })

  it('does nothing during a Conflict', async () => {
    const loadSource = vi.fn(async () => overlapping)
    const { session } = harness({
      loadSource,
      save: async () => {
        throw new ApiError(409, 'Ben changed this task since you started editing.')
      },
    })
    session.edit('mine\ntwo\nthree\n')
    await session.save()
    loadSource.mockClear()

    await session.refresh()

    expect(loadSource).not.toHaveBeenCalled()
    expect(session.snapshot.conflict).toEqual({ mine: 'mine\ntwo\nthree\n' })
  })

  it('takes a version announced during a Conflict once the Conflict is discarded', async () => {
    let theirs = overlapping
    const { session } = harness({
      loadSource: async () => theirs,
      save: async () => {
        throw new ApiError(409, 'Ben changed this task since you started editing.')
      },
    })
    session.edit('mine\ntwo\nthree\n')
    await session.save()
    theirs = { content: 'BEN AGAIN\n', version: 'v10' }
    await session.refresh()

    session.discard()
    await settle()

    expect(session.snapshot).toMatchObject({ text: 'BEN AGAIN\n', saveState: 'clean' })
  })

  it('ignores an answer that arrives after a Save', async () => {
    let answer: (source: DocSource) => void = () => {}
    const { session } = harness({
      loadSource: () => new Promise((resolve) => (answer = resolve)),
    })
    const refreshing = session.refresh()
    session.edit('mine')
    await session.save()

    answer(ben)
    await refreshing

    expect(session.snapshot.text).toBe('mine')
  })
})

describe('added Media files', () => {
  const blob = new Blob(['pixels'])

  function withFiles(
    drafts = memoryDrafts(),
    save: (files: DraftFile[]) => Promise<{ version: string }> = async () => ({ version: 'v2' }),
    draft?: Draft,
  ) {
    return new DocSession({
      noun: 'doc',
      mode: 'draft',
      board,
      path,
      source: original,
      draft,
      draftFiles: [...drafts.files.values()],
      drafts: drafts.store,
      save: (_content, _version, files) => save(files),
      loadSource: async () => original,
      missingMedia: (text, base) =>
        missingMedia(text, base, 'docs/guide.md', { ...noLinks, mediaFolder: 'docs/board/media' }),
    })
  }

  const recording = (drafts: MemoryDrafts, sent: string[][]) =>
    withFiles(drafts, async (files) => {
      sent.push(files.map((f) => f.name))

      return { version: `v${sent.length + 1}` }
    })

  it('still go with a later Save when the link comes back after a Save without it', async () => {
    const drafts = memoryDrafts()
    const sent: string[][] = []
    const session = recording(drafts, sent)

    await session.addFile('a.webp', blob)
    session.edit('![a](board/media/a.webp)')
    session.edit('no picture')
    await session.save()
    await settle()

    expect(drafts.files.size).toBe(0)

    session.edit('![a](board/media/a.webp)')
    await settle()

    expect(drafts.files.size).toBe(1)

    await session.save()

    expect(sent).toEqual([[], ['a.webp']])
    expect(drafts.files.size).toBe(0)
  })

  it('are removed when the session ends and the text does not use them', async () => {
    const drafts = memoryDrafts()
    const session = withFiles(drafts)

    await session.addFile('a.webp', blob)
    await session.addFile('removed.webp', blob)
    session.edit('![a](board/media/a.webp)')
    session.dispose()
    await settle()

    expect([...drafts.files.keys()]).toEqual(['a.webp'])
  })

  it('refuse a Save that links a file which is neither added nor on the Board', async () => {
    const sent: string[][] = []
    const session = recording(memoryDrafts(), sent)

    session.edit('![a](board/media/lost.webp)')
    await session.save()

    expect(sent).toEqual([])
    expect(session.snapshot).toMatchObject({ saveState: 'failed', dirty: true })
    expect(session.snapshot.failure).toContain('lost.webp')
  })

  it('are kept with the Draft and are back after a reload', async () => {
    const drafts = memoryDrafts()
    const session = withFiles(drafts)

    await session.addFile('a.webp', blob)
    session.edit('![a](board/media/a.webp)')
    await settle()

    expect(Object.keys(withFiles(drafts).snapshot.files)).toEqual(['a.webp'])
  })

  it('go with the Save only while the text uses them, and are gone after it', async () => {
    const drafts = memoryDrafts()
    const sent: string[][] = []
    const session = withFiles(drafts, async (files) => {
      sent.push(files.map((f) => f.name))

      return { version: 'v2' }
    })

    await session.addFile('a.webp', blob)
    await session.addFile('removed.webp', blob)
    session.edit('![a](board/media/a.webp)')
    await session.save()
    await settle()

    expect(sent).toEqual([['a.webp']])
    expect(drafts.files.size).toBe(0)
  })

  it('stay after a failed Save', async () => {
    const drafts = memoryDrafts()
    const session = withFiles(drafts, async () => {
      throw new ApiError(507, 'the Git LFS quota is used up')
    })

    await session.addFile('a.webp', blob)
    session.edit('![a](board/media/a.webp)')
    await session.save()

    expect(session.snapshot).toMatchObject({
      saveState: 'failed',
      failure: 'the Git LFS quota is used up',
    })
    expect(drafts.files.size).toBe(1)
  })

  it('are removed by a Discard, but not by taking the latest version after a Conflict', async () => {
    const drafts = memoryDrafts()
    const session = withFiles(drafts)

    await session.addFile('a.webp', blob)
    session.edit('![a](board/media/a.webp)')
    session.useLatest()
    await settle()

    expect(drafts.files.size).toBe(1)

    session.discard()
    await settle()

    expect(drafts.files.size).toBe(0)
  })

  it('are removed when the session ends unused, also after a Discard', async () => {
    const drafts = memoryDrafts()
    const session = withFiles(drafts)

    session.discard()
    await session.addFile('a.webp', blob)
    session.dispose()
    await settle()

    expect(drafts.files.size).toBe(0)
  })
})
