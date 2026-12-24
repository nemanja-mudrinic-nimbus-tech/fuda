import {
  keepPreviousData,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { useMemo } from 'react'
import { toast } from 'sonner'
import { ApiError, api, boardApi, isRefusal, type Card } from './api'
import { loginPath, openBoard, useBoardPath } from './boardPath'
import type { BoardListData } from './hosts'
import { noLinks, type LinkData } from './markdown'
import { applyPendingAssigns, type PendingAssign } from './assigns'
import { applyPendingMoves, type PendingMove } from './moves'

export const keys = {
  boards: ['boards'] as const,
  board: (board: string) => [board, 'board'] as const,
  task: (board: string, id: string) => [board, 'task', id] as const,
  search: (board: string, q: string) => [board, 'search', q] as const,
  archive: (board: string) => [board, 'archive'] as const,
  docList: (board: string) => [board, 'docList'] as const,
  links: (board: string, sha: string) => [board, 'links', sha] as const,
  doc: (board: string, path: string) => [board, 'doc', path] as const,
  guide: ['guide'] as const,
  guidePage: (slug: string) => ['guide', slug] as const,
  version: ['version'] as const,
}

export function useBoardApi() {
  const board = useBoardPath()

  return useMemo(() => boardApi(board), [board])
}

export function useBoardListing() {
  return useQuery({ queryKey: keys.boards, queryFn: api.boards, staleTime: 5 * 60_000 })
}

export function useBoard() {
  const board = useBoardPath()
  const api = useBoardApi()
  const query = useQuery({
    queryKey: keys.board(board),
    queryFn: api.board,
    refetchInterval: (query) => (isRefusal(query.state.error) ? false : 5_000),
    staleTime: 0,
    enabled: !!board,
  })
  const moves = usePendingMoves()
  const assigns = usePendingAssigns()
  const data = useMemo(
    () =>
      query.data ? applyPendingAssigns(applyPendingMoves(query.data, moves), assigns) : undefined,
    [query.data, moves, assigns],
  )

  return { ...query, data }
}

// a Move or an Assign, of one Board or of any
export function isSave(
  { options }: { options: { mutationKey?: readonly unknown[] } },
  board?: string,
) {
  const [owner, kind] = options.mutationKey ?? []

  return (kind === 'move' || kind === 'assign') && (board === undefined || owner === board)
}

type MoveVariables = { card: Card; column: string }

export function usePendingMoves(): PendingMove[] {
  const board = useBoardPath()
  const saving = useMutationState({
    filters: { mutationKey: [board, 'move'], status: 'pending' },
    select: (mutation) => mutation.state.variables as MoveVariables,
  })

  return useMemo(() => saving.map((v) => ({ cardId: v.card.id, column: v.column })), [saving])
}

function reportSaveFailure(
  client: QueryClient,
  { board, task, what, retry }: { board: string; task: string; what: string; retry: string },
  error: unknown,
) {
  const expired = error instanceof ApiError && error.status === 401
  const reason = error instanceof ApiError ? error.message : undefined
  const logIn = expired
    ? {
        label: 'Log in again',
        onClick: () =>
          window.location.assign(loginPath(window.location.pathname + window.location.search)),
      }
    : undefined

  // the card that went back is out of sight, so the message has to say which one it was
  if (board !== openBoard()) {
    const listed = client
      .getQueryData<BoardListData>(keys.boards)
      ?.boards.find((entry) => entry.path === board)
    toast.error(`${task} on ${listed?.title ?? board}: the ${what} was not saved`, {
      description: expired ? 'Your login expired.' : reason,
      action: logIn,
    })

    return
  }

  if (expired) {
    toast.error('Your login expired', {
      description: `The card went back. Log in again, then ${retry}.`,
      action: logIn,
    })

    return
  }

  toast.error(reason ?? `The ${what} was not saved`, { description: 'The card went back.' })
}

export function useMove() {
  const client = useQueryClient()
  const board = useBoardPath()
  const api = useBoardApi()

  return useMutation({
    mutationKey: [board, 'move'],
    mutationFn: ({ card, column }: MoveVariables) => api.move(card.id, card.status, column),
    onSettled: () => client.invalidateQueries({ queryKey: keys.board(board) }),
    onError: (error, { card }) =>
      reportSaveFailure(client, { board, task: card.id, what: 'move', retry: 'move it' }, error),
  })
}

type AssignVariables = { card: Pick<Card, 'id' | 'owners'>; owners: string[] }

export function usePendingAssigns(): PendingAssign[] {
  const board = useBoardPath()
  const saving = useMutationState({
    filters: { mutationKey: [board, 'assign'], status: 'pending' },
    select: (mutation) => mutation.state.variables as AssignVariables,
  })

  return useMemo(() => saving.map((v) => ({ cardId: v.card.id, owners: v.owners })), [saving])
}

export function useAssign() {
  const client = useQueryClient()
  const board = useBoardPath()
  const api = useBoardApi()

  return useMutation({
    mutationKey: [board, 'assign'],
    mutationFn: ({ card, owners }: AssignVariables) => api.assign(card.id, card.owners, owners),
    onSettled: (_data, _error, { card }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.board(board) }),
        client.invalidateQueries({ queryKey: keys.task(board, card.id) }),
      ]),
    onError: (error, { card }) =>
      reportSaveFailure(
        client,
        { board, task: card.id, what: 'change of owners', retry: 'pick the owners again' },
        error,
      ),
  })
}

export function useTask(id: string | undefined) {
  const board = useBoardPath()
  const api = useBoardApi()

  return useQuery({
    queryKey: keys.task(board, id ?? ''),
    queryFn: () => api.task(id!),
    enabled: !!id,
  })
}

export function useTextSearch(q: string | undefined, enabled: boolean) {
  const query = q?.trim() ?? ''
  const board = useBoardPath()
  const api = useBoardApi()

  return useQuery({
    queryKey: keys.search(board, query),
    queryFn: () => api.search(query),
    enabled: enabled && query.length > 1,
    placeholderData: keepPreviousData,
  })
}

export function useArchive() {
  const board = useBoardPath()
  const api = useBoardApi()

  return useQuery({ queryKey: keys.archive(board), queryFn: api.archive })
}

export function useDocList() {
  const board = useBoardPath()
  const api = useBoardApi()

  return useQuery({ queryKey: keys.docList(board), queryFn: api.docList })
}

export function useLinks(): LinkData | undefined {
  const { data: board } = useBoard()
  const boardPath = useBoardPath()
  const api = useBoardApi()
  const sha = board?.sync.branch.sha ?? ''
  const query = useQuery({
    queryKey: keys.links(boardPath, sha),
    queryFn: api.links,
    enabled: board !== undefined,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })

  return query.data ?? (query.isError ? noLinks : undefined)
}

export function useDoc(path: string) {
  const board = useBoardPath()
  const api = useBoardApi()

  return useQuery({
    queryKey: keys.doc(board, path),
    queryFn: () => api.doc(path),
    enabled: path !== '',
  })
}

export function useIsSyncing(): boolean {
  const board = useBoardPath()

  return useIsMutating({ mutationKey: [board, 'sync'] }) > 0
}

export function useSync() {
  const client = useQueryClient()
  const board = useBoardPath()
  const api = useBoardApi()

  return useMutation({
    mutationKey: [board, 'sync'],
    // A local folder is read in milliseconds; one second lets the sync icon make a full turn.
    mutationFn: () =>
      Promise.all([api.sync(), new Promise((resolve) => setTimeout(resolve, 1000))]),
    onSuccess: () => client.invalidateQueries(),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 429) {
        toast.info('Synced moments ago', { description: 'Try again in a few seconds.' })

        return
      }

      toast.error('Sync failed', { description: error.message })
    },
  })
}

export function useVersion() {
  return useQuery({ queryKey: keys.version, queryFn: api.version, staleTime: Infinity })
}

export function useGuide() {
  return useQuery({ queryKey: keys.guide, queryFn: api.guide, staleTime: Infinity })
}

export function useGuidePage(slug: string) {
  return useQuery({
    queryKey: keys.guidePage(slug),
    queryFn: () => api.guidePage(slug),
    staleTime: Infinity,
  })
}
