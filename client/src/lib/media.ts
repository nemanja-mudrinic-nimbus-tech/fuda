import { buttonVariants } from '@/components/ui/button'

export type Media =
  | { kind: 'image'; src: string; name: string }
  | { kind: 'video'; src: string; name: string; size?: number; codeUrl?: string }
  | { kind: 'missing'; name: string }

export type MediaBox = Exclude<Media, { kind: 'image' }>

export function isVideoPath(path: string): boolean {
  return /\.(mp4|mov|webm)$/i.test(path)
}

const beforeOwnLine = /^[ \t]*(?:>[ \t]*|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)*$/

// Whether a link with this text around it is alone on its line, quote and list markers aside.
export function aloneOnLine(before: string, after: string): boolean {
  return beforeOwnLine.test(before) && /^[ \t]*\\?$/.test(after)
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag)
  node.className = className

  if (text !== undefined) {
    node.textContent = text
  }

  return node
}

// spans, so that a box can stand inside a paragraph
function box(name: string, detail: string) {
  const node = element(
    'span',
    'not-prose my-1 flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm',
  )
  node.dataset.mediaBox = ''
  node.append(
    element('span', 'min-w-0 font-medium break-all', name),
    element('span', 'text-muted-foreground', detail),
  )

  return node
}

function sentence(reason: string): string {
  return reason.charAt(0).toUpperCase() + reason.slice(1)
}

// An img or video element does not say why it failed, so the server is asked again.
async function refusal(src: string): Promise<string | undefined> {
  if (!src.startsWith('/api/')) {
    return undefined
  }

  try {
    const res = await fetch(src, { headers: { Range: 'bytes=0-0' } })

    if (res.ok) {
      return undefined
    }

    const body = (await res.json().catch(() => ({}))) as { error?: string }

    return sentence(body.error ?? res.statusText)
  } catch {
    return 'No connection to fuda'
  }
}

export function watchImage(img: HTMLImageElement) {
  const src = img.getAttribute('src') ?? ''

  if (!src.startsWith('/api/') && !src.startsWith('blob:')) {
    return
  }

  img.addEventListener(
    'error',
    () => {
      void refusal(src).then((reason) =>
        img.replaceWith(box(img.alt || 'Image', reason ?? 'This browser cannot show this image')),
      )
    },
    { once: true },
  )
}

function player(media: Extract<Media, { kind: 'video' }>): HTMLElement {
  const start = box(media.name, media.size === undefined ? '' : formatSize(media.size))
  const play = element('button', buttonVariants({ variant: 'outline', size: 'sm' }), 'Play')
  play.type = 'button'
  // keeps the cursor of the editor where it is
  play.addEventListener('mousedown', (e) => e.preventDefault())
  play.addEventListener('click', (e) => {
    e.stopPropagation()
    const video = element('video', 'not-prose my-1 block max-h-[70vh] max-w-full rounded-lg')
    video.controls = true
    video.autoplay = true
    video.playsInline = true
    video.src = media.src
    video.addEventListener(
      'error',
      () => {
        void refusal(media.src).then((reason) => {
          const failed = box(media.name, reason ?? 'This browser cannot play this video')

          if (reason === undefined && media.codeUrl) {
            const link = element('a', 'text-primary underline', 'Open in the repository')
            link.href = media.codeUrl
            link.target = '_blank'
            link.rel = 'noreferrer'
            failed.append(link)
          }

          video.replaceWith(failed)
        })
      },
      { once: true },
    )
    start.replaceWith(video)
    void video.play()?.catch(() => undefined)
  })
  start.append(play)

  return start
}

export function mediaElement(media: Media): HTMLElement {
  if (media.kind === 'video') {
    return player(media)
  }

  if (media.kind === 'missing') {
    return box(media.name, 'Not found')
  }

  const img = document.createElement('img')
  img.alt = media.name
  img.src = media.src
  watchImage(img)

  return img
}

// Turns what the Markdown renderer left behind into players and boxes, and watches its images.
export function hydrateMedia(root: HTMLElement) {
  for (const img of root.querySelectorAll('img')) {
    watchImage(img)
  }

  for (const placeholder of root.querySelectorAll<HTMLElement>('span[data-media]')) {
    const { media: kind, src = '', name = '', size, codeUrl } = placeholder.dataset
    placeholder.replaceWith(
      mediaElement(
        kind === 'video'
          ? { kind, src, name, size: size === undefined ? undefined : Number(size), codeUrl }
          : { kind: 'missing', name },
      ),
    )
  }
}
