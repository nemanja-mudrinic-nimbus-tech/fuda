import { Check } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ValueButton, ValueLine } from '@/components/atoms/Value'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Column } from '@/lib/api'

export function StagePicker({
  current,
  choices,
  saving,
  onMove,
  children,
}: {
  current: string
  choices: Column[]
  saving: boolean
  onMove: (column: Column) => void
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)

  if (!saving && choices.length === 0) {
    return <ValueLine>{children}</ValueLine>
  }

  return (
    <DropdownMenu open={open} onOpenChange={(next) => setOpen(next && !saving)}>
      <DropdownMenuTrigger asChild>
        <ValueButton label="Stage" saving={saving}>
          <ValueLine>{children}</ValueLine>
        </ValueButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-40">
        {choices.map((column) => (
          <DropdownMenuItem
            key={column.id}
            aria-current={column.id === current || undefined}
            onSelect={() => {
              if (column.id !== current) {
                onMove(column)
              }
            }}
          >
            <span className="flex-1">{column.name}</span>
            {column.id === current && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
