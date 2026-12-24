import { Bot } from 'lucide-react'
import { useState } from 'react'
import { Hint } from '@/components/atoms/Hint'
import { ValueLine } from '@/components/atoms/Value'
import { usePeople } from '@/hooks/usePeople'
import { initials, personColor } from '@/lib/colors'
import { avatarUrl } from '@/lib/people'
import { cn } from '@/lib/utils'

export function Avatar({ id, role, className }: { id: string; role?: string; className?: string }) {
  const person = usePeople().personOf(id)
  const [broken, setBroken] = useState(false)
  const src = broken ? undefined : avatarUrl(person)
  const agent = person.kind === 'agent'
  const avatar = (
    <span
      style={{ backgroundColor: personColor(person.name) }}
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full text-[0.5625rem] font-semibold text-white',
        agent && 'rounded-md',
        className,
      )}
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
