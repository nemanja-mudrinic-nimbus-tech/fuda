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
import { type BoardListData, keepFailedHosts } from './hosts'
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
  const client = useQueryClient()

  return useQuery({
    queryKey: keys.boards,
    queryFn: async () => {
      const next = await api.boards()

      return keepFailedHosts(client.getQueryData<BoardListData>(keys.boards), next)
    },
    staleTime: 5 * 60_000,
    // repository access is granted on github.com, so a return to the window must read again
    refetchOnWindowFocus: 'always',
  })
}

export function useBoard() {
  const board = useBoardApi()
  const query = useQuery({
    queryKey: keys.board(board.path),
    queryFn: board.board,
    refetchInterval: (query) => (isRefusal(query.state.error) ? false : 5_000),
    staleTime: 0,
    enabled: !!board.path,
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

type MoveVariables = { card: Card; column: string }

export function usePendingMoves(): PendingMove[] {
  const board = useBoardPath()
  const saving = useMutationState({
    filters: { mutationKey: ['save', board, 'move'], status: 'pending' },
    select: (mutation) => mutation.state.variables as MoveVariables,
  })

  return useMemo(() => saving.map((v) => ({ cardId: v.card.id, column: v.column })), [saving])
}

type Save = { task: string; what: string; retry: string }

function saveFailureMessage({ task, what, retry }: Save, error: unknown, leftBoard?: string) {
  const expired = error instanceof ApiError && error.status === 401
  const reason = error instanceof ApiError ? error.message : undefined

  // the card that went back is out of sight, so the message has to say which one it was
  if (leftBoard !== undefined) {
    return {
      title: `${task} on ${leftBoard}: the ${what} was not saved`,
      description: expired ? 'Your login expired.' : reason,
    }
  }

  if (expired) {
    return {
      title: 'Your login expired',
      description: `The card went back. Log in again, then ${retry}.`,
    }
  }

  return { title: reason ?? `The ${what} was not saved`, description: 'The card went back.' }
}

function boardTitle(client: QueryClient, board: string) {
  const listed = client.getQueryData<BoardListData>(keys.boards)

  return listed?.boards.find((entry) => entry.path === board)?.title ?? board
}

function reportSaveFailure(client: QueryClient, board: string, save: Save, error: unknown) {
  const left = board !== openBoard()
  const { title, description } = saveFailureMessage(
    save,
    error,
    left ? boardTitle(client, board) : undefined,
  )
  const logIn = {
    label: 'Log in again',
    // the login follows the host of the Board that failed, which need not be the open one's
    onClick: () =>
      window.location.assign(
        loginPath(left ? `${board}/` : window.location.pathname + window.location.search),
      ),
  }

  toast.error(title, {
    description,
    action: error instanceof ApiError && error.status === 401 ? logIn : undefined,
  })
}

export function useMove() {
  const client = useQueryClient()
  const board = useBoardApi()

  return useMutation({
    mutationKey: ['save', board.path, 'move'],
    mutationFn: ({ card, column }: MoveVariables) => board.move(card.id, card.status, column),
    onSettled: () => client.invalidateQueries({ queryKey: keys.board(board.path) }),
    onError: (error, { card }) =>
      reportSaveFailure(
        client,
        board.path,
        { task: card.id, what: 'move', retry: 'move it' },
        error,
      ),
  })
}

type AssignVariables = { card: Pick<Card, 'id' | 'owners'>; owners: string[] }

export function usePendingAssigns(): PendingAssign[] {
  const board = useBoardPath()
  const saving = useMutationState({
    filters: { mutationKey: ['save', board, 'assign'], status: 'pending' },
    select: (mutation) => mutation.state.variables as AssignVariables,
  })

  return useMemo(() => saving.map((v) => ({ cardId: v.card.id, owners: v.owners })), [saving])
}

export function useAssign() {
  const client = useQueryClient()
  const board = useBoardApi()

  return useMutation({
    mutationKey: ['save', board.path, 'assign'],
    mutationFn: ({ card, owners }: AssignVariables) => board.assign(card.id, card.owners, owners),
    onSettled: (_data, _error, { card }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.board(board.path) }),
        client.invalidateQueries({ queryKey: keys.task(board.path, card.id) }),
      ]),
    onError: (error, { card }) =>
      reportSaveFailure(
        client,
        board.path,
        { task: card.id, what: 'change of owners', retry: 'pick the owners again' },
        error,
      ),
  })
}

export function useTask(id: string | undefined) {
  const board = useBoardApi()

  return useQuery({
    queryKey: keys.task(board.path, id ?? ''),
    queryFn: () => board.task(id!),
    enabled: !!id,
  })
}

export function useTextSearch(q: string | undefined, enabled: boolean) {
  const query = q?.trim() ?? ''
  const board = useBoardApi()

  return useQuery({
    queryKey: keys.search(board.path, query),
    queryFn: () => board.search(query),
    enabled: enabled && query.length > 1,
    placeholderData: keepPreviousData,
  })
}

export function useArchive() {
  const board = useBoardApi()

  return useQuery({ queryKey: keys.archive(board.path), queryFn: board.archive })
}

export function useDocList() {
  const board = useBoardApi()

  return useQuery({ queryKey: keys.docList(board.path), queryFn: board.docList })
}

export function useLinks(): LinkData | undefined {
  const { data } = useBoard()
  const board = useBoardApi()
  const sha = data?.sync.branch.sha ?? ''
  const query = useQuery({
    queryKey: keys.links(board.path, sha),
    queryFn: board.links,
    enabled: data !== undefined,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })

  return query.data ?? (query.isError ? noLinks : undefined)
}

export function useDoc(path: string) {
  const board = useBoardApi()

  return useQuery({
    queryKey: keys.doc(board.path, path),
    queryFn: () => board.doc(path),
    enabled: path !== '',
  })
}

export function useIsSyncing(): boolean {
  const board = useBoardPath()

  return useIsMutating({ mutationKey: [board, 'sync'] }) > 0
}

export function useSync() {
  const client = useQueryClient()
  const board = useBoardApi()

  return useMutation({
    mutationKey: [board.path, 'sync'],
    // A local folder is read in milliseconds; one second lets the sync icon make a full turn.
    mutationFn: () =>
      Promise.all([board.sync(), new Promise((resolve) => setTimeout(resolve, 1000))]),
    onSuccess: () => client.invalidateQueries(),
    onError: (error) => {
      // the message names no Board, so it would be read as one about the open Board
      if (board.path !== openBoard()) {
        return
      }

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
