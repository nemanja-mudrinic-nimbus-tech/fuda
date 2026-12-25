import { ApiError, type DocSaved, type DocSource } from './api'
import type { Draft, DraftFile, DraftStore } from './drafts'
import type { AddedFile } from './markdown'
import { mergeText } from './merge'

export type SaveState = 'clean' | 'unsaved' | 'saving' | 'saved' | 'failed'

export type DocSnapshot = {
  text: string
  revision: number
  discards: number
  saveState: SaveState
  dirty: boolean
  failure?: string
  conflict?: { mine: string }
  // the added Media files this session knows, by name
  files: Record<string, AddedFile>
}

export type EditedNoun = 'doc' | 'task'

export type DocSessionOptions = {
  noun: EditedNoun
  mode: 'draft' | 'autosave'
  board: string
  path: string
  source: DocSource
  draft?: Draft
  drafts: DraftStore
  draftFiles?: DraftFile[]
  // `files` are the added Media files that `content` uses and that are not stored yet
  save: (content: string, version: string, files: DraftFile[]) => Promise<DocSaved>
  // stores an added file at once, where a Save does not carry it
  storeFile?: (name: string, blob: Blob) => Promise<void>
  // the media files that `text` links and that neither the Board nor `base` has
  missingMedia?: (text: string, base: string) => string[]
  // the browser refused to keep an added file, so it is gone once the session ends
  onFileNotStored?: (name: string) => void
  loadSource: () => Promise<DocSource>
  onSaved?: () => void
}

const autosaveDelayMs = 500
const savedFadeMs = 3_000
const refreshRetryMs = 5_000

function failureText(error: unknown, noun: EditedNoun): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your login expired. Copy your changes, log in again, then reload the page.'
  }

  return error instanceof ApiError ? error.message : `The ${noun} was not saved.`
}

export class DocSession {
  snapshot: DocSnapshot

  private base: DocSource
  private saving = false
  // a newer version was seen and left alone, so it has to be fetched again later
  private behind = false
  private refreshes = 0
  private autosaveTimer: ReturnType<typeof setTimeout> | undefined
  private fadeTimer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private readonly listeners = new Set<() => void>()
  private readonly options: DocSessionOptions
  // added files that no Save has uploaded yet
  private readonly pending = new Map<string, DraftFile>()
  // those of them that a Save found unused and took out of the draft store
  private readonly unstored = new Set<string>()
  // a copy of a text dropped after a Conflict may still be pasted back, with its files
  private copied = false
  private missingMedia: DocSessionOptions['missingMedia']

  constructor(options: DocSessionOptions) {
    this.options = options
    this.missingMedia = options.missingMedia
    const { draft } = options
    const files: Record<string, AddedFile> = {}

    for (const file of options.draftFiles ?? []) {
      this.pending.set(file.name, file)
      files[file.name] = { url: URL.createObjectURL(file.blob), size: file.blob.size }
    }
    const edited = options.mode === 'draft' && draft !== undefined && draft.text !== draft.base

    if (draft && !edited) {
      void this.forget()
    }

    this.base = edited ? { content: draft.base, version: draft.baseVersion } : options.source
    this.snapshot = {
      text: edited ? draft.text : options.source.content,
      revision: 0,
      discards: 0,
      saveState: edited ? (draft.failure ? 'failed' : 'unsaved') : 'clean',
      dirty: edited,
      failure: edited ? draft.failure : undefined,
      files,
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.snapshot

  checkMediaWith(missingMedia: DocSessionOptions['missingMedia']) {
    this.missingMedia = missingMedia
  }

  edit(text: string) {
    if (this.snapshot.conflict || text === this.snapshot.text) {
      return
    }

    clearTimeout(this.fadeTimer)
    const dirty = text !== this.base.content
    const saveState = this.saving ? 'saving' : dirty ? 'unsaved' : 'clean'
    this.update({ text, dirty, saveState, failure: undefined })
    this.afterChange()

    if (!dirty) {
      this.catchUp()
    }
  }

  async addFile(name: string, blob: Blob) {
    const { board, path, mode, storeFile } = this.options

    const file = mode === 'autosave' ? undefined : { board, path, name, blob }

    if (file) {
      this.pending.set(name, file)
      this.unstored.delete(name)
    } else {
      await storeFile?.(name, blob)
    }

    const known = this.snapshot.files[name] ?? { url: URL.createObjectURL(blob), size: blob.size }
    this.update({ files: { ...this.snapshot.files, [name]: known } })

    // after the update: a Discard during a slow write has to find the file
    if (file) {
      await this.putInStore(file)
    }
  }

  async refresh(retry = true) {
    if (this.busy()) {
      this.behind = true

      return
    }

    clearTimeout(this.retryTimer)
    const request = ++this.refreshes
    const base = this.base
    const current = () => request === this.refreshes && base === this.base
    let theirs: DocSource

    try {
      theirs = await this.options.loadSource()
    } catch {
      if (current()) {
        this.behind = true

        // the Task data has already changed, so no later poll asks again
        if (retry) {
          this.retryTimer = setTimeout(() => void this.refresh(false), refreshRetryMs)
        }
      }

      return
    }

    if (current()) {
      this.follow(theirs)
    }
  }

  follow(theirs: DocSource) {
    if (this.busy()) {
      this.behind = true

      return
    }

    this.behind = false

    if (theirs.version === this.base.version) {
      return
    }

    const merged = mergeText(this.base.content, theirs.content, this.snapshot.text)

    if (merged === undefined) {
      this.behind = true

      return
    }

    this.base = theirs
    const dirty = merged !== theirs.content
    const failed = dirty && this.snapshot.saveState === 'failed'
    this.update({
      text: merged,
      revision: this.snapshot.revision + 1,
      saveState: failed ? 'failed' : dirty ? 'unsaved' : 'clean',
      dirty,
      failure: failed ? this.snapshot.failure : undefined,
    })
    this.afterChange()
  }

  async save() {
    if (this.saving || this.snapshot.conflict || !this.snapshot.dirty) {
      return
    }

    this.clearTimers()
    const sent = this.snapshot.text
    const lost = this.lostFile(sent)

    if (lost !== undefined) {
      this.update({
        saveState: 'failed',
        failure: `The media folder has no file ${lost}. Add the file again or remove its link.`,
      })
      this.keepDraft()

      return
    }

    const waiting = [...this.pending.values()]
    const used = waiting.filter((file) => sent.includes(file.name))
    this.saving = true
    this.update({ saveState: 'saving', failure: undefined })

    try {
      const saved = await this.options.save(sent, this.base.version, used)
      this.base = { content: saved.content ?? sent, version: saved.version }
      this.saving = false

      if (saved.content !== undefined && saved.content !== sent) {
        const now = this.snapshot.text
        const text = now === sent ? saved.content : (mergeText(sent, saved.content, now) ?? now)
        this.update({ text, revision: this.snapshot.revision + 1 })
      }

      for (const { name } of used) {
        this.removeFile(name)
      }

      // undo can bring the link to an unused file back, so the session keeps the file
      for (const { name } of waiting) {
        if (this.pending.has(name) && !this.snapshot.text.includes(name)) {
          this.unstored.add(name)
          this.removeFromStore(name)
        }
      }

      this.copied = false

      this.options.onSaved?.()
      this.finishSave()
    } catch (error) {
      this.saving = false

      if (error instanceof ApiError && error.status === 409) {
        await this.resolveConflict(error.message)
      } else {
        this.update({ saveState: 'failed', failure: failureText(error, this.options.noun) })
        this.keepDraft()

        if (!this.snapshot.dirty) {
          this.catchUp()
        }
      }
    }
  }

  discard() {
    const files = { ...this.snapshot.files }

    for (const name of this.pending.keys()) {
      URL.revokeObjectURL(files[name].url)
      delete files[name]
      this.removeFile(name)
    }

    this.snapshot = { ...this.snapshot, files }
    this.copied = false
    this.revert()
  }

  // drops the text, but keeps the added files, so that a copy of the text still finds them
  useLatest() {
    this.copied = true
    this.revert()
  }

  private revert() {
    this.clearTimers()
    this.update({
      text: this.base.content,
      revision: this.snapshot.revision + 1,
      discards: this.snapshot.discards + 1,
      saveState: 'clean',
      dirty: false,
      failure: undefined,
      conflict: undefined,
    })
    void this.forget()
    this.catchUp()
  }

  dispose() {
    this.clearTimers()
    clearTimeout(this.retryTimer)
    this.refreshes++

    if (this.options.mode === 'autosave') {
      void this.save()
    }

    // StrictMode disposes and subscribes again at once, so only a session without listeners is gone
    queueMicrotask(() => {
      if (this.listeners.size === 0) {
        this.removeLeftovers()

        for (const { url } of Object.values(this.snapshot.files)) {
          URL.revokeObjectURL(url)
        }
      }
    })
  }

  private lostFile(text: string) {
    // a Local Board has its files in the folder, where they can be put by hand, also later
    if (this.options.mode !== 'draft') {
      return undefined
    }

    return this.missingMedia?.(text, this.base.content).find(
      (name) => !Object.hasOwn(this.snapshot.files, name),
    )
  }

  private async putInStore(file: DraftFile) {
    try {
      await this.options.drafts.putFile(file)
    } catch {
      this.options.onFileNotStored?.(file.name)
    }
  }

  private removeFromStore(name: string) {
    const { board, path, drafts } = this.options
    void drafts.removeFile(board, path, name).catch(() => undefined)
  }

  private removeFile(name: string) {
    this.pending.delete(name)
    this.unstored.delete(name)
    this.removeFromStore(name)
  }

  // once the session ends nothing can undo back to a file that the text does not name
  private removeLeftovers() {
    if (this.copied) {
      return
    }

    const { text, conflict } = this.snapshot

    for (const name of this.pending.keys()) {
      if (!text.includes(name) && !conflict?.mine.includes(name)) {
        this.removeFromStore(name)
      }
    }
  }

  private finishSave() {
    const dirty = this.snapshot.text !== this.base.content
    this.update({ dirty, saveState: dirty ? 'unsaved' : 'saved' })
    this.afterChange()

    if (!dirty) {
      this.fadeTimer = setTimeout(() => this.update({ saveState: 'clean' }), savedFadeMs)
      this.catchUp()
    }
  }

  private async resolveConflict(message: string) {
    let theirs: DocSource

    try {
      theirs = await this.options.loadSource()
    } catch (error) {
      this.update({ saveState: 'failed', failure: failureText(error, this.options.noun) })
      this.keepDraft()

      return
    }

    const mine = this.snapshot.text
    const merged = mergeText(this.base.content, theirs.content, mine)
    const editedFrom = this.base
    this.base = theirs

    if (merged === undefined) {
      this.update({
        text: theirs.content,
        revision: this.snapshot.revision + 1,
        saveState: 'failed',
        dirty: false,
        failure: message,
        conflict: { mine },
      })

      if (this.options.mode === 'draft') {
        this.storeDraft(editedFrom, mine, message)
      }

      return
    }

    const dirty = merged !== theirs.content
    this.update({
      text: merged,
      revision: this.snapshot.revision + 1,
      saveState: dirty ? 'unsaved' : 'clean',
      dirty,
      failure: undefined,
    })
    this.afterChange()

    if (!dirty) {
      this.catchUp()
    }
  }

  private busy() {
    return this.snapshot.saveState === 'saving' || this.snapshot.conflict !== undefined
  }

  private catchUp() {
    if (this.behind) {
      void this.refresh()
    }
  }

  private afterChange() {
    this.keepDraft()

    if (this.options.mode === 'autosave' && this.snapshot.dirty) {
      clearTimeout(this.autosaveTimer)
      this.autosaveTimer = setTimeout(() => void this.save(), autosaveDelayMs)
    }
  }

  private keepDraft() {
    if (this.options.mode !== 'draft') {
      return
    }

    for (const name of this.unstored) {
      if (this.snapshot.text.includes(name)) {
        this.unstored.delete(name)
        void this.putInStore(this.pending.get(name)!)
      }
    }

    if (!this.snapshot.dirty) {
      void this.forget()

      return
    }

    const { saveState, failure, text } = this.snapshot
    this.storeDraft(this.base, text, saveState === 'failed' ? failure : undefined)
  }

  private storeDraft(editedFrom: DocSource, text: string, failure?: string) {
    const { board, path, drafts } = this.options
    void drafts
      .put({
        board,
        path,
        base: editedFrom.content,
        baseVersion: editedFrom.version,
        text,
        failure,
      })
      .catch(() => undefined)
  }

  private forget() {
    return this.options.drafts.remove(this.options.board, this.options.path).catch(() => undefined)
  }

  private clearTimers() {
    clearTimeout(this.autosaveTimer)
    clearTimeout(this.fadeTimer)
  }

  private update(change: Partial<DocSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change }

    for (const listener of this.listeners) {
      listener()
    }
  }
}
