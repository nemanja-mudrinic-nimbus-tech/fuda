import { Hint } from '@/components/atoms/Hint'
import { Badge } from '@/components/ui/badge'
import { labelText } from '@/lib/labels'
import { useLabelColor } from '@/hooks/useLabelColor'

export function LabelPill({
  label,
  active,
  showGroup = true,
  onClick,
}: {
  label: string
  active?: boolean
  showGroup?: boolean
  onClick?: () => void
}) {
  const { group, value } = labelText(label)
  const colorOf = useLabelColor()
  const content = (
    <>
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: colorOf(label) }}
      />
      {showGroup && group && group !== 'type' && group !== 'label' && (
        <span className="opacity-60">{group}</span>
      )}
      <span className="truncate">{value}</span>
    </>
  )

  if (!onClick) {
    return <Badge>{content}</Badge>
  }

  return (
    <Hint
      label={`${group ? `${group}: ` : ''}${value} · click to ${active ? 'remove the filter' : 'filter'}`}
    >
      <Badge asChild interactive variant={active ? 'active' : 'neutral'}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
        >
          {content}
        </button>
      </Badge>
    </Hint>
  )
}
