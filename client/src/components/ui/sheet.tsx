import * as React from 'react'
import { cn } from 'cn'
import { Dialog as SheetPrimitive } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { XIcon } from 'lucide-react'

const SheetContext = React.createContext({ open: false, covered: false })

// Open sheets, topmost last.
let openSheets: string[] = []
const watchers = new Set<() => void>()

function watchSheets(watcher: () => void) {
  watchers.add(watcher)

  return () => {
    watchers.delete(watcher)
  }
}

function changeSheets(next: string[]) {
  openSheets = next
  watchers.forEach((watcher) => watcher())
}

function useTopSheet() {
  return React.useSyncExternalStore(watchSheets, () => openSheets.at(-1))
}

function useSheetOpen() {
  return useTopSheet() !== undefined
}

// Non-modal, so that the app header keeps working while a sheet is open. The app keeps the page
// below the header out of reach, and a sheet under another one is out of reach too.
function Sheet({
  open,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root> & { open: boolean }) {
  const id = React.useId()
  const top = useTopSheet()

  React.useLayoutEffect(() => {
    if (!open) {
      return
    }

    changeSheets([...openSheets, id])

    return () => changeSheets(openSheets.filter((sheet) => sheet !== id))
  }, [open, id])

  return (
    <SheetContext value={{ open, covered: open && top !== id }}>
      <SheetPrimitive.Root data-slot="sheet" open={open} modal={false} {...props} />
    </SheetContext>
  )
}

function SheetTrigger({ ...props }: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

// Drawn here, because Radix draws no overlay for a non-modal dialog.
function SheetOverlay({ className, ...props }: React.ComponentProps<'div'>) {
  const { open } = React.useContext(SheetContext)

  return (
    <SheetPrimitive.Close asChild>
      <div
        data-slot="sheet-overlay"
        data-state={open ? 'open' : 'closed'}
        aria-hidden="true"
        className={cn(
          'fixed inset-0 z-50 bg-black/10 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
          className,
        )}
        {...props}
      />
    </SheetPrimitive.Close>
  )
}

const tabbable = 'a[href], button, input, select, textarea, [tabindex]'

function tabbables(root: Element) {
  return [...root.querySelectorAll<HTMLElement>(tabbable)].filter(
    (element) => element.tabIndex >= 0 && !element.matches(':disabled'),
  )
}

// Radix keeps Tab inside a sheet even when it is non-modal. This runs before its handler, which
// then finds the focus no longer at an edge and leaves it alone.
function tabToHeader(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) {
    return
  }

  const content = event.currentTarget
  const inside = tabbables(content)
  const edge = event.shiftKey ? inside[0] : inside.at(-1)
  const leaving =
    document.activeElement === edge || (event.shiftKey && document.activeElement === content)
  const header = leaving && document.querySelector('[data-slot="app-header"]')

  if (header) {
    const outside = tabbables(header)
    event.preventDefault()
    outside.at(event.shiftKey ? -1 : 0)?.focus()
  }
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: 'top' | 'right' | 'bottom' | 'left'
  showCloseButton?: boolean
}) {
  const { covered } = React.useContext(SheetContext)

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        inert={covered}
        // the overlay closes a sheet; presses and focus in the header or another layer do not
        onInteractOutside={(event) => event.preventDefault()}
        onKeyDown={tabToHeader}
        className={cn(
          'fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-[side=bottom]:data-open:slide-in-from-bottom-10 data-[side=left]:data-open:slide-in-from-left-10 data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:fade-out-0 data-[side=bottom]:data-closed:slide-out-to-bottom-10 data-[side=left]:data-closed:slide-out-to-left-10 data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10',
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot="sheet-close" asChild>
            <Button variant="ghost" className="absolute top-3 right-3" size="icon-sm">
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-0.5 p-4', className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn('mt-auto flex flex-col gap-2 p-4', className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('font-heading text-base font-medium text-foreground', className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  useSheetOpen,
}
