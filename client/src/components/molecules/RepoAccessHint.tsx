import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function RepoAccessHint({ url }: { url: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
      <div className="min-w-0 flex-1 basis-48 text-sm">
        <p>Your repo not showing? Check whether fuda has access to it.</p>
        <p className="mt-1 text-xs text-muted-foreground">
          fuda lists repositories whose name starts with <code>fuda-</code>, and others it was set
          up to list.
        </p>
      </div>
      <Button variant="outline" size="sm" asChild>
        <a href={url} target="_blank" rel="noreferrer">
          Configure on GitHub
          <ExternalLink />
        </a>
      </Button>
    </div>
  )
}
