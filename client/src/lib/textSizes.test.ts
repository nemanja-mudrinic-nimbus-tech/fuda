import { describe, expect, it } from 'vitest'

// The rule these patterns enforce is the text size table in CONTRIBUTING.md.
const sources = import.meta.glob<string>(
  [
    '/src/**/*.{ts,tsx,css}',
    '!/src/**/*.test.{ts,tsx}',
    // initials, which have to fit their circle
    '!/src/components/atoms/Person.tsx',
    // chart labels in px: the viewBox already scales them with the zoom
    '!/src/components/organisms/insights/ActivityChart.tsx',
    // sets the root size, which is the zoom
    '!/src/hooks/useZoom.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const typed = [
  // text-[13px], text-[length:…], text-(length:…): a colour in the brackets is fine
  /(?<![\w-])text-(?:\[(?:length:|\.?\d|calc|clamp|min\(|max\()|\(length:)[^\s'"`;,]*/g,
  // font-size in CSS and [font-size:…], fontSize in objects and JSX, and the font shorthand
  /(?<![\w-])(?:font-size['"]?\s*:|fontSize['"]?\s*[:=]|font\s*:(?=[^,;}\n]*\d))[^,;}\]\n]*/g,
]
const allowed = /(?:[[:=]\s*['"{]*)(?:0\.875em|inherit|var\(--text-[\w-]+\))['"}\]]*$/

function offences(file: string, source: string): string[] {
  return source.split('\n').flatMap((line, index) =>
    typed
      .flatMap((pattern) => line.match(pattern) ?? [])
      .filter((found) => !allowed.test(found.trim()))
      .map((found) => `${file}:${index + 1}: ${found.trim()}`),
  )
}

describe('text sizes', () => {
  it('come from the size list', () => {
    // An empty stylesheet would pass unchecked: see `test.css` in vite.config.ts.
    expect(sources['/src/index.css']).toContain('--text-2xs:')

    expect(
      Object.entries(sources).flatMap(([file, source]) => offences(file, source)),
      'see the text size table in CONTRIBUTING.md',
    ).toEqual([])
  })
})
