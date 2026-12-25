import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { HostIcon } from '@/components/atoms/HostIcon'
import { RepoAccessHint } from '@/components/molecules/RepoAccessHint'
import { Button } from '@/components/ui/button'
import { useBoardLink } from '@/hooks/useBoardLink'
import { loginPath } from '@/lib/boardPath'
import { grantAccessUrl, hostLabel, logOut, onlyBoard } from '@/lib/hosts'
import { useBoardListing } from '@/lib/queries'

export function BoardList() {
  const { data, error } = useBoardListing()
  const only = data && onlyBoard(data)
  const router = useRouter()
  const boardLink = useBoardLink()

  useEffect(() => {
    if (only) {
      router.history.replace(`${only.path}/`)
    }
  }, [only, router])

  if (error && !data) {
    return (
      <p className="p-6 text-sm text-muted-foreground">Could not list Boards: {error.message}</p>
    )
  }

  if (!data || only) {
    return <p className="p-6 text-sm text-muted-foreground">Loading Boards…</p>
  }

  const { boards, hosts } = data
  const grantAccess = grantAccessUrl(data)
  const failed = hosts.filter((host) => host.error).map((host) => hostLabel(host.host))
  // logged out of every host, the login buttons explain the empty list
  const noBoards =
    boards.length === 0 && (hosts.length === 0 || hosts.some((host) => host.loggedIn))

  return (
    <main className="mx-auto w-full max-w-md p-6">
      {noBoards && failed.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          Could not list Boards on {failed.join(' and ')}.
        </p>
      ) : noBoards ? (
        <p className="text-sm text-muted-foreground">
          No Boards yet. Create a repository whose name starts with <code>fuda-</code> (on GitHub,
          install the fuda GitHub App on it).
        </p>
      ) : (
        <>
          <h1 className="mb-3 text-base font-semibold">Boards</h1>
          <ul className="flex flex-col gap-1">
            {boards.map((board) => (
              <li key={board.path}>
                <a
                  {...boardLink(`${board.path}/`)}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:border-foreground/20"
                >
                  <HostIcon host={board.host} className="size-4 shrink-0" />
                  <span className="truncate">{board.repo}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {grantAccess && (
        <div className="mt-4">
          <RepoAccessHint url={grantAccess} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {hosts.map((host) =>
          host.loggedIn ? (
            <Button
              key={host.host}
              variant="outline"
              size="sm"
              onClick={() => void logOut(host.host)}
            >
              Log out of {hostLabel(host.host)}
            </Button>
          ) : (
            <Button key={host.host} size="sm" asChild>
              <a href={loginPath('/', host.login)}>Log in to {hostLabel(host.host)}</a>
            </Button>
          ),
        )}
        {hosts.length > 1 && hosts.some((host) => host.loggedIn) && (
          <Button variant="ghost" size="sm" onClick={() => void logOut()}>
            Log out of all
          </Button>
        )}
      </div>
    </main>
  )
}
