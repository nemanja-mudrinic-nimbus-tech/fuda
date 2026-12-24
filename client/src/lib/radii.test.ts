import { describe, expect, it } from 'vitest'

// The rule these two patterns enforce is the radius table in CONTRIBUTING.md.
const sources = import.meta.glob<string>(
  [
    '/src/**/*.{ts,tsx,css}',
    '!/src/**/*.test.{ts,tsx}',
    '!/src/components/ui/**',
    '!/src/components/atoms/Logo.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const roundedClass = /(?<![\w-])rounded(?!\w)[^\s'"`;,]*/g
const allowedClass = /^rounded(-(t|r|b|l|s|e|tl|tr|br|bl|ss|se|ee|es))?-(none|sm|md|lg|xl|full)!?$/
const radiusValue =
  /(?:border(?:-[a-z]+)*-radius|border(?:[A-Z][a-z]+)*Radius)['"]?\s*[:=]([^,;}]*)/g

function offences(file: string, source: string): string[] {
  return source.split('\n').flatMap((line, index) => {
    const classes = [...line.matchAll(roundedClass)]
      .map(([name]) => name)
      .filter((name) => !allowedClass.test(name))
    const values = [...line.matchAll(radiusValue)]
      .filter(([, value]) => !value.includes('var(--radius'))
      .map(([declaration]) => declaration.trim())

    return [...classes, ...values].map((found) => `${file}:${index + 1}: ${found}`)
  })
}

describe('corner radii', () => {
  it('come from the radius scale', () => {
    // An empty stylesheet would pass unchecked: see `test.css` in vite.config.ts.
    expect(sources['/src/index.css']).toContain('--radius:')

    expect(Object.entries(sources).flatMap(([file, source]) => offences(file, source))).toEqual([])
  })
})
