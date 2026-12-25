import { createFileRoute } from '@tanstack/react-router'
import { Loader2Icon } from 'lucide-react'
import { lazy, Suspense, useRef } from 'react'
import { NoDocSelected } from '@/components/molecules/NoDocSelected'
import { DocHeader } from '@/components/molecules/DocHeader'
import { RichContent } from '@/components/molecules/RichContent'
import { TaskPill } from '@/components/atoms/TaskPill'
import { DocTree } from '@/components/organisms/DocTree'
import { useBoard, useDoc, useDocList, useLinks } from '@/lib/queries'

const DocEditor = lazy(() => import('@/components/organisms/DocEditor'))

export const Route = createFileRoute('/docs/$')({
  component: DocPage,
})

const defaultDoc = 'board/README.md'

function DocPage() {
  const { _splat: requested = '' } = Route.useParams()
  const { data: paths } = useDocList()
  const { data: board } = useBoard()
  const links = useLinks()
  const pageRef = useRef<HTMLElement>(null)
  const path = requested || (paths?.includes(defaultDoc) ? defaultDoc : '')
  const { data: doc, error, isPending } = useDoc(path)

  const backlinks = doc && doc.backlinks.length > 0 && (
    <footer className="mt-8 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
      Mentioned by{' '}
      {doc.backlinks.map((id) => (
        <TaskPill key={id} id={id} />
      ))}
    </footer>
  )

  const readView = (
    <>
      {path !== '' && <DocHeader path={path} exists={!!doc} />}
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-6">
        {path === '' && paths && <NoDocSelected />}
        {path !== '' && isPending && !error && (
          <Loader2Icon
            aria-label="Loading doc"
            className="mx-auto mt-16 animate-spin text-muted-foreground"
          />
        )}
        {error && (
          <p className="text-sm text-muted-foreground">This doc does not exist in the repo.</p>
        )}
        {doc && (
          <>
            <RichContent
              markdown={doc.markdown}
              docPath={links ? `${links.docsRoot}/${doc.path}` : ''}
              links={links}
              taskIds={board?.cards.map((c) => c.id) ?? []}
            />
            {backlinks}
          </>
        )}
      </div>
    </>
  )

  return (
    <div className="flex min-h-0 flex-1">
      <DocTree paths={paths ?? []} openPath={path} />
      {/* focusable, so that the focus has a place to go after a Discard */}
      <main
        ref={pageRef}
        tabIndex={-1}
        className="flex flex-1 flex-col overflow-y-auto outline-none"
      >
        <div className="flex w-full flex-1 flex-col">
          {path !== '' && board?.readOnly === false && links ? (
            <Suspense fallback={<DocHeader path={path} exists={false} />}>
              <DocEditor
                key={path}
                path={path}
                links={links}
                local={board.origin.host === 'local'}
                addsMedia={board.origin.host !== 'azure'}
                fallback={readView}
                footer={backlinks}
                pageRef={pageRef}
              />
            </Suspense>
          ) : (
            readView
          )}
        </div>
      </main>
    </div>
  )
}
