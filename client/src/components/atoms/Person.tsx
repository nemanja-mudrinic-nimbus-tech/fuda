import { cva, type VariantProps } from 'class-variance-authority'
import { Bot } from 'lucide-react'
import { useState } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { ValueLine } from '@/components/atoms/Value'
import { usePeople } from '@/hooks/usePeople'
import { initials, personColor } from '@/lib/colors'
import { avatarUrl } from '@/lib/people'

// The initials have to fit the circle, so the two sizes go together.
const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white',
  {
    variants: {
      size: {
        xs: 'size-3.5 text-[0.375rem]',
        sm: 'size-4 text-[0.4375rem]',
        md: 'size-4.5 text-[0.5rem]',
        lg: 'size-5 text-[0.5625rem]',
      },
      ring: {
        card: 'ring-2 ring-card',
        background: 'ring-2 ring-background',
      },
    },
    defaultVariants: {
      size: 'lg',
    },
  },
)

export function Avatar({
  id,
  role,
  size,
  ring,
}: { id: string; role?: string } & VariantProps<typeof avatarVariants>) {
  const person = usePeople().personOf(id)
  const [broken, setBroken] = useState(false)
  const src = broken ? undefined : avatarUrl(person)
  const agent = person.kind === 'agent'
  const avatar = (
    <span
      style={{ backgroundColor: personColor(person.name) }}
      className={avatarVariants({ size, ring })}
    >
      {agent ? (
        <Bot aria-label="Agent" className="size-[70%]" />
      ) : src ? (
        <img src={src} alt="" className="size-full object-cover" onError={() => setBroken(true)} />
      ) : (
        initials(person.name)
      )}
    </span>
  )

  if (!role) {
    return avatar
  }

  return <Hint label={`${role}: ${person.name}${agent ? ' (agent)' : ''}`}>{avatar}</Hint>
}

export function PersonName({ id }: { id: string }) {
  return usePeople().personOf(id).name
}

export function PeopleList({ ids }: { ids: string[] }) {
  return (
    <span className="flex min-w-0 flex-col">
      {ids.map((id) => (
        <ValueLine key={id}>
          <Avatar id={id} />
          <span className="min-w-0">
            <PersonName id={id} />
          </span>
        </ValueLine>
      ))}
    </span>
  )
}
