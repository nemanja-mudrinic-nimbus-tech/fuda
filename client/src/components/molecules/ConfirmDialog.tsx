import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export type Confirmation = {
  open: boolean
  title: string
  description: string
  cancelLabel: string
  confirmLabel: string
  destructive: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  destructive,
  onCancel,
  onConfirm,
  fallbackFocus,
}: Confirmation & { fallbackFocus: () => HTMLElement | null | undefined }) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const returnRef = useRef<Element>(null)

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          returnRef.current = document.activeElement
          cancelRef.current?.focus()
        }}
        // a dialog opened without a trigger does not return the focus on its own
        onCloseAutoFocus={() => {
          const before = returnRef.current
          const target =
            before instanceof HTMLElement && before.isConnected && before !== document.body
              ? before
              : fallbackFocus()
          target?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancelRef} variant="outline" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
