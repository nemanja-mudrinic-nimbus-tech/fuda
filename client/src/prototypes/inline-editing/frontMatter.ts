const frontMatterPattern = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)(?:[ \t]*\r?\n)*/

export function splitFrontMatter(source: string): { head: string; body: string } {
  const match = frontMatterPattern.exec(source)

  if (!match) {
    return { head: '', body: source }
  }

  return { head: match[0], body: source.slice(match[0].length) }
}
