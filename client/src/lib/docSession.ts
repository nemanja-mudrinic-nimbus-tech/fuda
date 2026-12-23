import { ApiError, type DocSaved, type DocSource } from './api'
import type { Draft, DraftStore } from './drafts'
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
  save: (content: string, version: string) => Promise<DocSaved>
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

  constructor(options: DocSessionOptions) {
    this.options = options
    const { draft } = options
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
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.snapshot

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
    this.saving = true
    this.update({ saveState: 'saving', failure: undefined })

    try {
      const { version } = await this.options.save(sent, this.base.version)
      this.base = { content: sent, version }
      this.saving = false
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
