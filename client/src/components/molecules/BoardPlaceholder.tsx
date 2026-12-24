const card = 'animate-pulse rounded-lg bg-muted'

// Grey until the Board has loaded once; it waits a moment, so a fast Board does not blink.
export function BoardPlaceholder({ view }: { view: 'board' | 'list' }) {
  return (
    <main
      className="flex min-h-0 flex-1 animate-appear-late flex-col"
      aria-label="Loading the board"
    >
      <div className="h-[calc(3.25rem+1px)] shrink-0 border-b border-border/60 bg-card/50" />
      {view === 'list' ? (
        <div className="px-3 pt-3 sm:px-4">
          <div className="mx-auto flex max-w-6xl flex-col gap-1.5 rounded-xl border border-border bg-card p-1.5">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div key={row} className={`${card} h-8.5`} />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden px-3 pt-3 pb-3 sm:px-4 sm:pb-4">
          {[3, 2, 4, 2].map((cards, column) => (
            <div
              key={column}
              className="flex w-[85vw] shrink-0 flex-col gap-1.5 rounded-xl bg-muted/50 px-1.5 pt-10 pb-1.5 sm:w-76 dark:bg-muted/30"
            >
              {Array.from({ length: cards }, (_, index) => (
                <div key={index} className={`${card} h-20 shrink-0`} />
              ))}
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
