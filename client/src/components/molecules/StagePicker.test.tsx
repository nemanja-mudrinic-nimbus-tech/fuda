// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Column } from '@/lib/api'
import { StagePicker } from './StagePicker'

afterEach(cleanup)

const column = (id: string, name: string): Column => ({
  id,
  name,
  statuses: [name.toLowerCase()],
  prOpen: false,
  done: false,
  unknown: false,
  activity: false,
})

const choices = [column('backlog', 'Backlog'), column('testing', 'Testing')]

function picker(options: { choices: Column[]; saving?: boolean }) {
  const onMove = vi.fn()
  render(
    <TooltipProvider>
      <StagePicker
        current="backlog"
        choices={options.choices}
        saving={options.saving ?? false}
        onMove={onMove}
      >
        Backlog
      </StagePicker>
    </TooltipProvider>,
  )

  return onMove
}

async function openWithKeyboard() {
  screen.getByRole('button').focus()
  await userEvent.keyboard('{Enter}')
}

describe('StagePicker', () => {
  it('shows only the value when the card cannot move', () => {
    picker({ choices: [] })
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Backlog')).toBeTruthy()
  })

  it('moves the card to the chosen stage with the keyboard', async () => {
    const onMove = picker({ choices })
    await openWithKeyboard()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(onMove).toHaveBeenCalledExactlyOnceWith(choices[1])
  })

  it('ticks the current stage and moves nowhere when it is picked', async () => {
    const onMove = picker({ choices })
    await openWithKeyboard()
    const current = screen.getByRole('menuitem', { name: 'Backlog' })
    expect(current.getAttribute('aria-current')).toBe('true')

    await userEvent.click(current)

    expect(onMove).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('cannot be opened while saving', async () => {
    picker({ choices: [], saving: true })
    expect(screen.getByRole('status', { name: 'Saving' })).toBeTruthy()

    await openWithKeyboard()

    expect(screen.queryByRole('menu')).toBeNull()
  })
})
