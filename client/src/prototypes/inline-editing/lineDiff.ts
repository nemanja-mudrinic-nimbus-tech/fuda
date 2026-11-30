export type DiffLine = { kind: '-' | '+'; text: string }

export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0

  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++
  }

  let endA = a.length
  let endB = b.length

  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }

  const midA = a.slice(start, endA)
  const midB = b.slice(start, endB)
  const width = midB.length + 1
  const lcs = new Uint32Array((midA.length + 1) * width)

  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        midA[i] === midB[j]
          ? lcs[(i + 1) * width + j + 1] + 1
          : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1])
    }
  }

  const out: DiffLine[] = []
  let i = 0
  let j = 0

  while (i < midA.length && j < midB.length) {
    if (midA[i] === midB[j]) {
      i++
      j++
    } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) {
      out.push({ kind: '-', text: midA[i++] })
    } else {
      out.push({ kind: '+', text: midB[j++] })
    }
  }

  while (i < midA.length) {
    out.push({ kind: '-', text: midA[i++] })
  }

  while (j < midB.length) {
    out.push({ kind: '+', text: midB[j++] })
  }

  return out
}

export function formatDiff(diff: DiffLine[], limit = 24): string {
  const shown = diff.slice(0, limit).map((line) => `${line.kind} ${JSON.stringify(line.text)}`)

  if (diff.length > limit) {
    shown.push(`… ${diff.length - limit} more changed lines`)
  }

  return shown.join('\n')
}
