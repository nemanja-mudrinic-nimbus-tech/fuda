import { defaultFilter } from 'cmdk'
import { Check } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Avatar, PeopleList } from '@/components/atoms/Person'
import { ValueButton, ValueLine } from '@/components/atoms/Value'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import type { Person } from '@/lib/api'
import { ownerChoices, sameOwners, toggleOwner } from '@/lib/assigns'
import { personOf } from '@/lib/people'

// One opening of the list: what the person saw then, and what they have picked since.
type Visit = { seen: string[]; picks: string[]; choices: string[]; top: number }

export function OwnerPicker({
  people,
  owners,
  me,
  saving,
  readOnly,
  onChange,
}: {
  people: Person[]
  owners: string[]
  me?: string
  saving: boolean
  readOnly: boolean
  onChange: (owners: string[], seen: string[]) => Promise<unknown>
}) {
  const [visit, setVisit] = useState<Visit>()
  // shown until the save has taken over, so the old owners do not flash in between
  const [sent, setSent] = useState<string[]>()
  const box = useRef<HTMLDivElement>(null)
  const unsent = useRef({ visit, onChange })
  const shown = visit?.picks ?? sent ?? owners
  const busy = saving || sent !== undefined
  useLeaveWarning(!!visit && !sameOwners(visit.picks, visit.seen))

  useLayoutEffect(() => {
    unsent.current = { visit, onChange }
  })

  const save = () => {
    const { visit, onChange } = unsent.current
    unsent.current.visit = undefined

    if (visit && !sameOwners(visit.picks, visit.seen)) {
      setSent(visit.picks)
      void onChange(visit.picks, visit.seen).then(() => setSent(undefined))
    }
  }

  // leaving the Task with the list open unmounts the picker without closing it
  const saveOnUnmount = useRef(save)
  useEffect(() => {
    const leave = saveOnUnmount.current

    return () => leave()
  }, [])

  const value =
    shown.length > 0 ? (
      <PeopleList ids={shown} />
    ) : (
      <ValueLine>
        <span className="text-muted-foreground">No owner</span>
      </ValueLine>
    )

  // a list that is already open stays, so its picks still reach the server and get an answer
  if (readOnly && !visit) {
    return value
  }

  return (
    // modal, so that a click outside closes the list and not the panel with it
    <Popover
      modal
      open={!!visit}
      onOpenChange={(open) => {
        if (!open) {
          save()
          setVisit(undefined)
        } else if (!busy) {
          setVisit({
            seen: owners,
            picks: owners,
            choices: ownerChoices(
              people.map((p) => p.id),
              owners,
              me,
            ),
            top: box.current!.offsetHeight,
          })
        }
      }}
    >
      <div ref={box} className="relative w-full">
        <PopoverTrigger asChild>
          <ValueButton saving={busy}>{value}</ValueButton>
        </PopoverTrigger>
        {/* The trigger grows with the owners, so the list hangs from where its bottom was on opening.
            After the trigger in the tree, or Radix keeps the trigger as the anchor. */}
        <PopoverAnchor asChild>
          <span className="absolute -left-2 h-0 w-[calc(100%+1rem)]" style={{ top: visit?.top }} />
        </PopoverAnchor>
      </div>
      <PopoverContent
        align="start"
        avoidCollisions={false}
        collisionPadding={4}
        className="w-56 max-w-(--radix-popover-content-available-width) p-0"
      >
        <Command
          // ranks me above everyone else who matches the search
          filter={(value, search, keywords) => {
            const score = defaultFilter(value, search, keywords)

            return score && value === me ? score + 1 : score
          }}
        >
          <CommandInput placeholder="Find a person…" />
          {/* keeps the focus in the search field, so typing and arrow keys work after a click */}
          <CommandList
            className="max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-3rem))]"
            onMouseDown={(e) => e.preventDefault()}
          >
            <CommandEmpty>No one found.</CommandEmpty>
            {visit?.choices.map((id) => {
              const person = personOf(people, id)

              return (
                <CommandItem
                  key={id}
                  value={id}
                  // the primitive's own hidden check takes width and truncates names
                  className="[&>svg.ml-auto]:hidden"
                  keywords={[
                    person.name,
                    ...person.aliases,
                    ...(person.github ? [person.github] : []),
                  ]}
                  onSelect={() => setVisit((v) => v && { ...v, picks: toggleOwner(v.picks, id) })}
                >
                  <Avatar id={id} className="size-4.5 text-[0.5rem]" />
                  <span className="flex min-w-0 flex-1 gap-1">
                    <span className="truncate">{person.name}</span>
                    {id === me && <span className="shrink-0 text-muted-foreground">(me)</span>}
                  </span>
                  {visit.picks.includes(id) && <Check aria-label="Owner" className="size-3.5" />}
                </CommandItem>
              )
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
