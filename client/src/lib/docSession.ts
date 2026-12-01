import { ApiError, type DocSaved, type DocSource } from './api'
import type { Draft, DraftStore } from './drafts'
import { mergeText } from './merge'

export type SaveState = 'clean' | 'unsaved' | 'saving' | 'saved' | 'failed'

export type DocSnapshot = {
  text: string
  revision: number
  saveState: SaveState
  dirty: boolean
  failure?: string
  conflict?: { mine: string }
}

export type DocSessionOptions = {
  mode: 'draft' | 'autosave'
  board: string
  path: string
  source: DocSource
  draft?: Draft
  drafts: DraftStore
  save: (content: string, version: string) => Promise<DocSaved>
  loadSource: () => Promise<DocSource>
  onSaved?: () => void
  autosaveDelayMs?: number
  savedFadeMs?: number
}

function failureText(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your login expired. Copy your changes, log in again, then reload the page.'
  }

  return error instanceof ApiError ? error.message : 'The doc was not saved.'
}

export class DocSession {
  snapshot: DocSnapshot

  private base: DocSource
  private saving = false
  private autosaveTimer: ReturnType<typeof setTimeout> | undefined
  private fadeTimer: ReturnType<typeof setTimeout> | undefined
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
      saveState: edited ? 'unsaved' : 'clean',
      dirty: edited,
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

    this.clearFade()
    const dirty = text !== this.base.content
    const saveState = this.saving ? 'saving' : dirty ? 'unsaved' : 'clean'
    this.update({ text, dirty, saveState, failure: undefined })
    this.keepDraft()

    if (this.options.mode === 'autosave' && dirty) {
      this.scheduleWrite()
    }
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
        this.update({ saveState: 'failed', failure: failureText(error) })
      }
    }
  }

  flush() {
    return this.save()
  }

  discard() {
    this.clearTimers()
    this.update({
      text: this.base.content,
      revision: this.snapshot.revision + 1,
      saveState: 'clean',
      dirty: false,
      failure: undefined,
      conflict: undefined,
    })
    void this.forget()
  }

  dispose() {
    this.clearTimers()

    if (this.options.mode === 'autosave') {
      void this.save()
    }
  }

  private finishSave() {
    const dirty = this.snapshot.text !== this.base.content
    this.update({ dirty, saveState: dirty ? 'unsaved' : 'saved' })
    this.keepDraft()

    if (dirty) {
      if (this.options.mode === 'autosave') {
        this.scheduleWrite()
      }

      return
    }

    this.fadeTimer = setTimeout(
      () => this.update({ saveState: 'clean' }),
      this.options.savedFadeMs ?? 3_000,
    )
  }

  private async resolveConflict(message: string) {
    let theirs: DocSource

    try {
      theirs = await this.options.loadSource()
    } catch (error) {
      this.update({ saveState: 'failed', failure: failureText(error) })

      return
    }

    const mine = this.snapshot.text
    const merged = mergeText(this.base.content, theirs.content, mine)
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
    this.keepDraft()

    if (this.options.mode === 'autosave' && dirty) {
      this.scheduleWrite()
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

    const { board, path } = this.options
    void this.options.drafts
      .put({
        board,
        path,
        base: this.base.content,
        baseVersion: this.base.version,
        text: this.snapshot.text,
      })
      .catch(() => undefined)
  }

  private forget() {
    return this.options.drafts.remove(this.options.board, this.options.path).catch(() => undefined)
  }

  private scheduleWrite() {
    clearTimeout(this.autosaveTimer)
    this.autosaveTimer = setTimeout(() => void this.save(), this.options.autosaveDelayMs ?? 500)
  }

  private clearFade() {
    clearTimeout(this.fadeTimer)
  }

  private clearTimers() {
    clearTimeout(this.autosaveTimer)
    this.clearFade()
  }

  private update(change: Partial<DocSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change }

    for (const listener of this.listeners) {
      listener()
    }
  }
}
