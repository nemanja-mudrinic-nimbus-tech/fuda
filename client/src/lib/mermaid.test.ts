import { describe, expect, it } from 'vitest'
import { sizeInRem } from './mermaid'

describe('sizeInRem', () => {
  it('turns the diagram width into rem and leaves widths inside the diagram alone', () => {
    const inner = '<div style="max-width: 200px;">A</div></svg>'
    expect(sizeInRem(`<svg width="100%" style="max-width: 424px;">${inner}`)).toBe(
      `<svg width="100%" style="max-width: 26.5rem;">${inner}`,
    )
  })
})
