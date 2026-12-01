export type FrontMatterField = { key: string; value: string }

const field = /^([A-Za-z0-9_][^:#]*?):(?:\s+(.*))?$/

function unquoted(value: string): string {
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value
}

export function frontMatterFields(lines: string[]): FrontMatterField[] {
  const fields: FrontMatterField[] = []

  for (const line of lines) {
    const match = field.exec(line.trimEnd())

    if (match) {
      fields.push({ key: match[1], value: unquoted((match[2] ?? '').trim()) })
      continue
    }

    const text = line.trim().replace(/^-\s+/, '')
    const last = fields.at(-1)

    if (last && text !== '' && !text.startsWith('#')) {
      last.value = last.value ? `${last.value}, ${unquoted(text)}` : unquoted(text)
    }
  }

  return fields
}
