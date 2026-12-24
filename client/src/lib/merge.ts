import { diff3Merge } from 'node-diff3'

export function lines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+/g) ?? []
}

export function mergeText(base: string, theirs: string, mine: string): string | undefined {
  const regions = diff3Merge(lines(mine), lines(base), lines(theirs))
  let merged = ''

  for (const region of regions) {
    if (region.conflict) {
      return undefined
    }

    merged += region.ok.join('')
  }

  return merged
}
