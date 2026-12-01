// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { SaveState } from '@/lib/docSession'
import { SaveStateDot } from './SaveStateDot'

afterEach(cleanup)

describe('SaveStateDot', () => {
  it.each<[SaveState, string]>([
    ['unsaved', 'Unsaved changes'],
    ['saving', 'Saving…'],
    ['saved', 'Saved'],
    ['failed', 'Save failed'],
  ])('says %s in words for screen readers', (state, label) => {
    render(<SaveStateDot state={state} />)

    expect(screen.getByRole('img', { name: label })).toBeTruthy()
  })

  it('is hidden from screen readers and invisible when there is nothing to report', () => {
    const { container } = render(<SaveStateDot state="clean" />)

    expect(screen.queryByRole('img')).toBeNull()
    expect(container.firstElementChild?.className).toContain('opacity-0')
  })
})
