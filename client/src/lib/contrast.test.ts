import { describe, expect, it } from 'vitest'

// The limits these hold are the colour rule in CONTRIBUTING.md.
const css = Object.values(
  import.meta.glob<string>('/src/index.css', { query: '?raw', import: 'default', eager: true }),
)[0]

const surfaces = ['page', 'background', 'card', 'popover', 'muted', 'accent']
const limits = [
  {
    ratio: 4.5,
    tokens: ['foreground', 'muted-foreground', 'primary', 'destructive', 'heading'],
  },
  {
    ratio: 3,
    tokens: [
      'status-backlog',
      'status-in-progress',
      'status-in-review',
      'status-merged',
      'status-testing',
      'status-validated',
      'status-done',
      'status-other',
      'checkbox-edge',
    ],
  },
]

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255

    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)

  return (high + 0.05) / (low + 0.05)
}

describe('the dark theme', () => {
  it('keeps text, status icons and checkbox edges readable on every surface', () => {
    const block = /^\.dark \{([^}]*)\}/m.exec(css)?.[1] ?? ''
    const colors = new Map(
      [...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map(([, name, hex]) => [name, hex]),
    )
    const color = (token: string) => {
      const hex = colors.get(token)

      if (!hex) {
        throw new Error(`.dark in index.css has no six-digit colour for --${token}`)
      }

      return hex
    }

    const tooFaint = limits.flatMap(({ ratio, tokens }) =>
      tokens.flatMap((token) =>
        surfaces.flatMap((surface) => {
          const measured = contrast(color(token), color(surface))

          return measured < ratio
            ? [`--${token} on --${surface}: ${measured.toFixed(2)}:1, needs ${ratio}:1`]
            : []
        }),
      ),
    )

    expect(tooFaint).toEqual([])
  })
})
