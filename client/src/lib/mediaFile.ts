const maxMediaSize = 50 * 1024 * 1024

const typeByExtension: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}

export const mediaAccept = Object.keys(typeByExtension)
  .map((extension) => `.${extension}`)
  .join(',')

export function isMediaPath(path: string): boolean {
  return Object.hasOwn(typeByExtension, path.slice(path.lastIndexOf('.') + 1).toLowerCase())
}

export type PreparedFile = { name: string; stem: string; blob: Blob }

export type ToWebp = (image: Blob) => Promise<Blob>

async function encodeWebp(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')!
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  // Safari cannot write WebP from a canvas, and the encoder is large, so it is loaded when needed
  const { default: encode } = await import('@jsquash/webp/encode')
  const webp = await encode(context.getImageData(0, 0, canvas.width, canvas.height), {
    quality: 90,
  })

  return new Blob([webp], { type: 'image/webp' })
}

function extensionOf(file: File): string {
  const named = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? ''

  if (Object.hasOwn(typeByExtension, named)) {
    return named
  }

  // a pasted file can come without a usable name
  return Object.keys(typeByExtension).find((e) => typeByExtension[e] === file.type) ?? ''
}

function stemOf(name: string): string {
  const stem = name
    .replace(/\.[^.]*$/, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')

  return stem || 'file'
}

async function shortHash(blob: Blob): Promise<string> {
  // a page served over plain HTTP has no crypto.subtle; a random name still cannot collide
  const bytes = crypto.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
    : crypto.getRandomValues(new Uint8Array(4))

  return Array.from(bytes.subarray(0, 4), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Checks a file a person adds, converts a PNG or JPEG to WebP, and names it.
export async function prepareMedia(file: File, toWebp: ToWebp = encodeWebp): Promise<PreparedFile> {
  let extension = extensionOf(file)

  if (!extension) {
    throw new Error(`${file.name}: only PNG, JPEG, GIF, SVG, WebP, MP4, MOV and WebM can be added.`)
  }

  if (file.size > maxMediaSize) {
    throw new Error(`${file.name} is larger than 50 MB.`)
  }

  if (file.size === 0) {
    throw new Error(`${file.name} is empty.`)
  }

  let blob: Blob = file

  if (['png', 'jpg', 'jpeg'].includes(extension)) {
    const webp = await toWebp(file).catch(() => undefined)

    if (webp && webp.size < file.size) {
      blob = webp
      extension = 'webp'
    }
  }

  const stem = stemOf(file.name)

  return { name: `${await shortHash(blob)}-${stem}.${extension}`, stem, blob }
}
