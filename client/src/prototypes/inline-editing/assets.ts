import { BOARD_PREFIX } from '@/lib/boardPath'

export function resolveAsset(source: string, docPath: string): string {
  if (/^(https?:|data:|\/)/.test(source)) {
    return source
  }

  const segments = `docs/${docPath}`.split('/').slice(0, -1)

  for (const part of source.split('#')[0].split('/')) {
    if (part === '..') {
      segments.pop()
    } else if (part !== '.' && part !== '') {
      segments.push(part)
    }
  }

  return `/api${BOARD_PREFIX}/files?path=${encodeURIComponent(segments.join('/'))}`
}
