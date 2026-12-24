import { RefreshCw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Hint } from '@/components/atoms/Hint'
import { Button } from '@/components/ui/button'
import type { SyncStatus } from '@/lib/api'
import { useIsSyncing, useSync } from '@/lib/queries'
import { cn } from '@/lib/utils'

function ago(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))

  if (seconds < 60) {
    return 'just now'
  }

  if (seconds < 3600) {
    return `${Math.round(seconds / 60)} min ago`
  }

  return `${Math.round(seconds / 3600)} h ago`
}

function shortSha(sha: string): string {
  return sha.startsWith('worktree-') ? 'working tree' : sha.slice(0, 7)
}

function useSyncErrorToast(lastError: string | undefined) {
  const shown = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (lastError && lastError !== shown.current) {
      toast.warning('The last sync failed', {
        description: `${lastError}. Showing the last good copy.`,
      })
    }

    shown.current = lastError
  }, [lastError])
}

export function SyncIndicator({ sync }: { sync?: SyncStatus }) {
  const { mutate } = useSync()
  const syncing = useIsSyncing()
  useSyncErrorToast(sync?.lastError)

  return (
    <Hint
      label={
        sync ? <>Read the repo now. Last read {ago(sync.branch.syncedAt)}</> : 'No Board is loaded'
      }
    >
      <Button
        variant="outline"
        // a fixed width, so neither a loading Board nor a new "synced" text moves its neighbours
        className={cn(
          'w-12 gap-2 bg-card shadow-xs header-sm:w-24 header-lg:w-38',
          sync && 'disabled:opacity-100',
        )}
        aria-label="Sync now"
        disabled={!sync || syncing}
        onClick={() => mutate()}
      >
        <RefreshCw className={cn('size-3.5 text-muted-foreground', syncing && 'animate-spin')} />
        <span className={cn('hidden header-sm:inline', sync && 'header-lg:hidden')}>Sync</span>
        {sync && (
          <span className="hidden min-w-0 flex-1 flex-col items-start gap-0.5 text-[0.6875rem] leading-none header-lg:flex">
            <span>synced {ago(sync.branch.syncedAt)}</span>
            <span className="font-mono text-[0.625rem] text-muted-foreground">
              {shortSha(sync.branch.sha)}
            </span>
          </span>
        )}
        <span
          className={cn(
            // Level with the first of the two lines, which only the wide header shows.
            'size-1.5 shrink-0 rounded-full',
            sync && 'header-lg:-translate-y-1.5',
            !sync
              ? 'bg-muted-foreground'
              : syncing || sync.lastError
                ? 'bg-amber-500'
                : 'bg-primary',
            syncing && 'animate-saving',
          )}
        />
      </Button>
    </Hint>
  )
}
