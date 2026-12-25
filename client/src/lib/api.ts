import { loginPath, openBoard } from './boardPath'
import type { BoardListData } from './hosts'
import type { LinkData } from './markdown'

export type Column = {
  id: string
  name: string
  statuses: string[]
  prOpen: boolean
  done: boolean
  days?: number
  unknown: boolean
  activity: boolean
}

export type Card = {
  id: string
  title: string
  status: string
  column: string
  owners: string[]
  testers: string[]
  labels: string[]
  prefix: string
  added: string
  claimed: string
  done?: string
  prs: number[]
  prRef?: string
  openPrs: OpenPr[]
  blockedBy?: string
  blockedByIds: string[]
  blocks: string[]
  references: string[]
  referencedBy: string[]
  activity?: Activity
  archived: boolean
  path: string
}

export type Activity = {
  when?: string
  actor?: string
  event?: string
  result?: string
  usage?: string
  text: string
  details?: string[]
}

export type OpenPr = { number: number; url: string; author?: string; authorId?: string }

export type Person = {
  id: string
  name: string
  aliases: string[]
  github?: string
  kind: 'human' | 'agent'
}

export type Me = { login: string; personId?: string }

export type LabelGroup = { name: string; values: string[] }

export type Facets = {
  statuses: string[]
  people: Person[]
  testers: string[]
  labelGroups: LabelGroup[]
  labelColors: Record<string, string>
  prefixes: string[]
}

export type EpicOverview = {
  epic: string
  path: string
  body: string
  counts: Record<string, number>
  archived: number
}

export type Problem = { path: string; reason: string }

export type BranchStatus = { branch: string; sha: string; syncedAt: string }

export type SyncStatus = {
  branch: BranchStatus
  lastAttempt: string
  lastError?: string
}

export type Host = 'github' | 'azure' | 'local'

export type Origin = { host: Host; repo: string; url?: string }

export type BoardData = {
  title: string
  prLink?: string
  origin: Origin
  columns: Column[]
  cards: Card[]
  facets: Facets
  overviews: EpicOverview[]
  problems: Problem[]
  sync: SyncStatus
  readOnly: boolean
  addsMedia: boolean
  me?: Me
}

export type BoardListing = { host: Host; repo: string; path: string; title: string }

export type TaskDetail = Card & {
  custom: { key: string; value: string }[]
  activities: Activity[]
  path: string
  markdown: string
}

export type DocDetail = { path: string; title: string; markdown: string; backlinks: string[] }

export type DocSource = { content: string; version: string }

// `content` is set when the server saved another text than it was sent
export type DocSaved = { version: string; content?: string }

export type AddedMedia = { name: string; oid: string; size: number }

export type DocSave = { path: string; version: string; content: string; media?: AddedMedia[] }

export type TaskSave = { version: string; content: string; media?: AddedMedia[] }

export type GuidePage = { slug: string; title: string }

export type GuideContent = GuidePage & { markdown: string }

export type VersionData = { version: string; boardFormat: string }

export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// The answer will not change by asking again: there is no such thing, or no access to it.
export function isRefusal(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404)
}

async function request<T>(
  url: string,
  init?: RequestInit,
  { redirectToLogin = true, board }: { redirectToLogin?: boolean; board?: string } = {},
): Promise<T> {
  const res = await fetch(url, init)

  // a late answer from a Board that was left must not take the window away from the open one
  if (res.status === 401 && redirectToLogin && (board === undefined || board === openBoard())) {
    window.location.assign(loginPath(window.location.pathname + window.location.search))

    return new Promise<T>(() => {})
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body.error ?? res.statusText, body.code)
  }

  return res.status === 202 || res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  boards: () => request<BoardListData>('/api/boards'),
  version: () => request<VersionData>('/api/version'),
  guide: () => request<GuidePage[]>('/api/guide'),
  guidePage: (slug: string) => request<GuideContent>(`/api/guide/${encodeURIComponent(slug)}`),
}

export function boardApi(board: string) {
  const scoped = `/api${board}`
  const read = <T>(path: string) => request<T>(scoped + path, undefined, { board })
  // the caller reports a 401, so unsaved work is not thrown away by a redirect
  const readInPlace = <T>(path: string) =>
    request<T>(scoped + path, undefined, { redirectToLogin: false })
  const write = <T>(path: string, body: object) =>
    request<T>(
      scoped + path,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { redirectToLogin: false },
    )
  const task = (id: string) => `/tasks/${encodeURIComponent(id)}`

  return {
    path: board,
    board: () => read<BoardData>('/board'),
    task: (id: string) => read<TaskDetail>(task(id)),
    search: (q: string) => read<string[]>(`/search?q=${encodeURIComponent(q)}`),
    archive: () => read<Card[]>('/archive'),
    docList: () => read<string[]>('/docs/list'),
    links: () => read<LinkData>('/links'),
    doc: (path: string) => read<DocDetail>(`/docs?path=${encodeURIComponent(path)}`),
    docSource: (path: string) =>
      readInPlace<DocSource>(`/docs/source?path=${encodeURIComponent(path)}`),
    saveDoc: (save: DocSave) => write<DocSaved>('/docs/save', save),
    taskSource: (id: string) => readInPlace<DocSource>(`${task(id)}/source`),
    saveTask: (id: string, save: TaskSave) => write<DocSaved>(`${task(id)}/save`, save),
    addMedia: async (name: string, blob: Blob) =>
      request<AddedMedia>(
        `${scoped}/media?name=${encodeURIComponent(name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          // the macOS app sends an empty body for a Blob
          body: await blob.arrayBuffer(),
        },
        { redirectToLogin: false },
      ),
    move: (id: string, seen: string, column: string) =>
      write<void>(`${task(id)}/move`, { seen, column }),
    assign: (id: string, seen: string[], owners: string[]) =>
      write<void>(`${task(id)}/assign`, { seen, owners }),
    sync: () => request<void>(`${scoped}/sync`, { method: 'POST' }, { board }),
  }
}

export function prHref(template: string | undefined, n: number): string | undefined {
  return template?.replace('{n}', String(n))
}
