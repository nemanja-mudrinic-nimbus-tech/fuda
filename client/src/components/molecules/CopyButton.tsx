import { Check, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Hint } from '@/components/atoms/Hint'

export function CopyButton({
  text,
  label,
  icon: Icon,
}: {
  text: () => string
  label: string
  icon: LucideIcon
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) {
      return
    }

    const timer = setTimeout(() => setCopied(false), 1500)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Hint label={label}>
      <button
        type="button"
        aria-label={label}
        className="inline-flex shrink-0 items-center gap-1 rounded-sm px-1 font-sans text-muted-foreground hover:text-foreground"
        onClick={() => void navigator.clipboard.writeText(text()).then(() => setCopied(true))}
      >
        {copied ? <Check className="size-3" /> : <Icon className="size-3" />}
        {copied && 'Copied'}
      </button>
    </Hint>
  )
}
