// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Person } from '@/lib/api'
import { OwnerPicker } from './OwnerPicker'

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = () => {}
})

afterEach(cleanup)

const person = (id: string, name: string): Person => ({ id, name, kind: 'human', aliases: [] })
const people = [person('milan', 'Milan Ilic'), person('ana', 'Ana Ilic'), person('bo', 'Bo Berg')]

function picker(owners: string[], me?: string) {
  const onChange = vi.fn(() => Promise.resolve())
  const element = (current: string[]) => (
    <OwnerPicker
      people={people}
      owners={current}
      me={me}
      saving={false}
      readOnly={false}
      onChange={onChange}
    />
  )
  const client = new QueryClient()
  const view = render(element(owners), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <TooltipProvider>{children}</TooltipProvider>
      </QueryClientProvider>
    ),
  })

  return { onChange, view, refresh: (next: string[]) => view.rerender(element(next)) }
}

const open = () => userEvent.click(screen.getByRole('button'))
const pick = (name: string) =>
  userEvent.click(screen.getByRole('option', { name: new RegExp(name) }))
const close = () => act(() => userEvent.keyboard('{Escape}'))
const options = () => screen.getAllByRole('option').map((o) => o.textContent)

describe('OwnerPicker', () => {
  it('saves several picks once, when the list closes', async () => {
    const { onChange } = picker([])
    await open()
    await pick('Ana Ilic')
    await pick('Bo Berg')
    expect(onChange).not.toHaveBeenCalled()

    await close()

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['ana', 'bo'], [])
  })

  it('saves nothing when the owners end up the same', async () => {
    const { onChange } = picker(['ana', 'bo'])
    await open()
    await pick('Ana Ilic')
    await pick('Ana Ilic')

    await close()

    expect(onChange).not.toHaveBeenCalled()
  })

  it('saves the picks when it is removed with the list open', async () => {
    const { onChange, view } = picker([])
    await open()
    await pick('Ana Ilic')

    view.unmount()

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['ana'], [])
  })

  it('sends the owners seen on opening, not the ones that arrived since', async () => {
    const { onChange, refresh } = picker(['ana'])
    await open()
    refresh(['milan'])
    await pick('Bo Berg')

    await close()

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['ana', 'bo'], ['ana'])
  })

  it('unlocks after a save that fails', async () => {
    const { onChange } = picker([])
    onChange.mockRejectedValueOnce(new Error('offline'))
    await open()
    await pick('Ana Ilic')
    await close()

    await open()

    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('lists me first and marked, also in search results', async () => {
    picker([], 'milan')
    await open()
    expect(options()[0]).toContain('Milan Ilic(me)')

    await userEvent.keyboard('ilic')

    expect(options()).toHaveLength(2)
    expect(options()[0]).toContain('Milan Ilic(me)')
  })

  it('keeps the opening order after a search is cleared', async () => {
    picker([], 'bo')
    await open()
    const opening = options()

    // ranks Ana above Milan, the reverse of the list, and leaves me out
    await userEvent.keyboard('an')
    expect(options()).toHaveLength(2)
    await userEvent.clear(screen.getByRole('combobox'))

    expect(options()).toEqual(opening)
  })
})
