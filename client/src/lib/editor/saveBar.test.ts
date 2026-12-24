import { describe, expect, it } from 'vitest'
import { coversCursor, pinnedTop } from '@/lib/editor/saveBar'

const panelHeight = 800
const barHeight = 50

describe('where the Save bar sits', () => {
  it('stays right below a short text on the first screen', () => {
    expect(pinnedTop(400, 0, panelHeight, barHeight)).toBeUndefined()
  })

  it('stays below a short text while the panel scrolls through a long Activity', () => {
    expect(pinnedTop(100, 300, panelHeight, barHeight)).toBeUndefined()
  })

  it('sits on the bottom edge when a long text ends below the panel', () => {
    expect(pinnedTop(2000, 0, panelHeight, barHeight)).toBe(750)
  })

  it('stays on the bottom edge once its place has been scrolled past', () => {
    expect(pinnedTop(-200, 2200, panelHeight, barHeight)).toBe(750)
  })
})

describe('whether the Save bar covers the cursor', () => {
  const barTop = 750

  it('does when the cursor is behind the bar', () => {
    expect(coversCursor({ top: 760, bottom: 780 }, barTop, panelHeight)).toBe(true)
  })

  it('does when the bar cuts through the cursor line', () => {
    expect(coversCursor({ top: 740, bottom: 760 }, barTop, panelHeight)).toBe(true)
  })

  it('does not when the cursor is above the bar, also out of view', () => {
    expect(coversCursor({ top: 700, bottom: 720 }, barTop, panelHeight)).toBe(false)
    expect(coversCursor({ top: -900, bottom: -880 }, barTop, panelHeight)).toBe(false)
  })

  it('does not when the cursor is below the panel', () => {
    expect(coversCursor({ top: 820, bottom: 840 }, barTop, panelHeight)).toBe(false)
  })
})
