import { describe, expect, it } from 'vitest'

// The rule these patterns enforce is the radius table in CONTRIBUTING.md.
const sources = import.meta.glob<string>(
  [
    '/src/**/*.{ts,tsx,css}',
    '!/src/**/*.test.{ts,tsx}',
    '!/src/components/ui/**',
    '!/src/components/atoms/Logo.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const sizes = 'sm|md|lg|xl'
const suffixedClass = /(?<![\w-])rounded-[^\s'"`;,]*/g
const allowedClass = new RegExp(
  `^rounded(-(t|r|b|l|s|e|tl|tr|br|bl|ss|se|ee|es))?-(none|${sizes}|full)!?$`,
)
// A bare `rounded` is also an ordinary word, so it only counts where class names are written.
const classList = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|@apply [^;\n]*/g
const bareClass = /(?<![^\s'"`:!])rounded!?(?![^\s'"`;])/g
const radiusValue =
  /(?:border(?:-[a-z]+)*-radius|border(?:[A-Z][a-z]+)*Radius)['"]?\s*[:=]([^,;}]*)/g
const allowedValue = new RegExp(`^var\\(--radius-(${sizes})\\)$`)

function offences(file: string, source: string): string[] {
  const at = (line: number, found: string) => `${file}:${line}: ${found}`

  const bare = [...source.matchAll(classList)].flatMap((list) =>
    [...list[0].matchAll(bareClass)].map((found) =>
      at(source.slice(0, list.index + found.index).split('\n').length, found[0]),
    ),
  )
  const rest = source.split('\n').flatMap((line, index) => {
    const classes = [...line.matchAll(suffixedClass)]
      .map(([name]) => name)
      .filter((name) => !allowedClass.test(name))
    const values = [...line.matchAll(radiusValue)]
      .filter(([, value]) => !allowedValue.test(value.replace(/['"`\s]/g, '')))
      .map(([declaration]) => declaration.trim())

    return [...classes, ...values].map((found) => at(index + 1, found))
  })

  return [...bare, ...rest]
}

describe('corner radii', () => {
  it('come from the radius scale', () => {
    // An empty stylesheet would pass unchecked: see `test.css` in vite.config.ts.
    expect(sources['/src/index.css']).toContain('--radius:')

    expect(
      Object.entries(sources).flatMap(([file, source]) => offences(file, source)),
      'see the radius table in CONTRIBUTING.md',
    ).toEqual([])
  })
})
