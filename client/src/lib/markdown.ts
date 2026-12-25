import { type FrontMatterField, frontMatterFields } from './frontMatter'
import type { Element, ElementContent, Root } from 'hast'
import { aloneOnLine, isVideoPath, type Media, type MediaBox } from './media'
import { isMediaPath } from './mediaFile'
import rehypeSanitize, { defaultSchema, type Options as Schema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { SKIP, visit } from 'unist-util-visit'

export type LinkData = {
  prefix: string
  docsRoot: string
  docs: string[]
  assets: string[]
  videos: Record<string, number>
  mediaFolder: string
  tasks: Record<string, string>
  codeUrl: string
  // files of a Draft, which the server does not list yet
  added?: Record<string, AddedFile>
}

export type AddedFile = { url: string; size: number }

export const noLinks: LinkData = {
  prefix: '',
  docsRoot: '',
  docs: [],
  assets: [],
  videos: {},
  mediaFolder: '',
  tasks: {},
  codeUrl: '',
}

function isExternal(dest: string): boolean {
  return dest.startsWith('http://') || dest.startsWith('https://')
}

function cleanPath(p: string): string {
  const parts: string[] = []

  for (const part of p.split('/')) {
    if (part === '' || part === '.') {
      continue
    }

    if (part === '..' && parts.length > 0 && parts.at(-1) !== '..') {
      parts.pop()
    } else {
      parts.push(part)
    }
  }

  return parts.join('/') || '.'
}

function dirOf(p: string): string {
  const slash = p.lastIndexOf('/')

  return slash < 0 ? '.' : cleanPath(p.slice(0, slash))
}

function decoded(p: string): string {
  try {
    return decodeURIComponent(p)
  } catch {
    return p
  }
}

function repoPathOf(target: string, dir: string): string {
  return decoded(cleanPath(`${dir}/${target}`))
}

function splitFragment(dest: string): [string, string] {
  const hash = dest.indexOf('#')

  return hash < 0 ? [dest, ''] : [dest.slice(0, hash), dest.slice(hash + 1)]
}

function isExternalSource(dest: string): boolean {
  return isExternal(dest) || dest.startsWith('data:') || dest.startsWith('/')
}

function mediaLinks(markdown: string, docPath: string, mediaFolder: string): string[] {
  const dir = dirOf(docPath)
  const found: string[] = []

  visit(unified().use(remarkParse).use(remarkGfm).parse(markdown), (node) => {
    if (node.type !== 'link' && node.type !== 'image' && node.type !== 'definition') {
      return
    }

    const repoPath = repoPathOf(splitFragment(node.url)[0], dir)

    if (
      !isExternalSource(node.url) &&
      repoPath.startsWith(`${mediaFolder}/`) &&
      isMediaPath(repoPath)
    ) {
      found.push(repoPath)
    }
  })

  return found
}

// the names of the media files that `text` links and that neither the Board nor `base` has
export function missingMedia(
  text: string,
  base: string,
  docPath: string,
  links: LinkData,
): string[] {
  const { mediaFolder } = links
  const known = new Set([...links.assets, ...mediaLinks(base, docPath, mediaFolder)])

  return mediaLinks(text, docPath, mediaFolder)
    .filter((repoPath) => !known.has(repoPath))
    .map((repoPath) => repoPath.slice(mediaFolder.length + 1))
}

export type LinkResolver = {
  link: (dest: string) => string | undefined
  // what `![](dest)` shows
  media: (dest: string, alt: string) => Media
  // the player of a link to a video in the repository
  video: (dest: string, text: string) => MediaBox | undefined
}

export function linkResolver(links: LinkData, docPath: string): LinkResolver {
  const docs = new Set(links.docs)
  const assets = new Set(links.assets)
  const dir = dirOf(docPath)
  const added = links.added ?? {}
  const assetUrl = (repoPath: string) =>
    Object.hasOwn(added, repoPath)
      ? added[repoPath].url
      : `/api${links.prefix}/files?path=${encodeURIComponent(repoPath)}`
  const codeHref = (repoPath: string) =>
    links.codeUrl === '' || repoPath.startsWith('..')
      ? undefined
      : links.codeUrl.replace('{path}', repoPath.split('/').map(encodeURIComponent).join('/'))
  const listed = (repoPath: string) => Object.hasOwn(added, repoPath) || assets.has(repoPath)
  const nameOf = (target: string, label: string) =>
    label || decoded(target.slice(target.lastIndexOf('/') + 1))
  const videoOrMissing = (repoPath: string, name: string): MediaBox => {
    if (!listed(repoPath)) {
      return { kind: 'missing', name }
    }

    const draft = Object.hasOwn(added, repoPath) ? added[repoPath] : undefined

    return {
      kind: 'video',
      src: assetUrl(repoPath),
      name,
      size: draft?.size ?? links.videos[repoPath],
      codeUrl: draft ? undefined : codeHref(repoPath),
    }
  }
  const media = (dest: string, alt: string): Media => {
    const [target] = splitFragment(dest)

    if (isExternalSource(dest)) {
      return isVideoPath(target)
        ? { kind: 'video', src: dest, name: nameOf(target, alt) }
        : { kind: 'image', src: dest, name: alt }
    }

    const repoPath = repoPathOf(target, dir)

    return listed(repoPath) && !isVideoPath(repoPath)
      ? { kind: 'image', src: assetUrl(repoPath), name: alt }
      : videoOrMissing(repoPath, nameOf(target, alt))
  }

  return {
    media,
    video(dest, text) {
      const [target] = splitFragment(dest)
      const repoPath = repoPathOf(target, dir)

      // the server lists only the files under the docs root, so a link out of it stays a link
      return isExternalSource(dest) ||
        !isVideoPath(target) ||
        !repoPath.startsWith(`${links.docsRoot}/`)
        ? undefined
        : videoOrMissing(repoPath, nameOf(target, text))
    },
    link(dest) {
      if (dest === '' || dest.startsWith('#')) {
        return dest
      }

      if (isExternal(dest) || dest.startsWith('mailto:') || dest.startsWith('/guide/')) {
        return dest
      }

      if (dest.startsWith('/')) {
        return undefined
      }

      const [target, fragment] = splitFragment(dest)
      const repoPath = repoPathOf(target, dir)
      const taskId = Object.hasOwn(links.tasks, repoPath) ? links.tasks[repoPath] : undefined

      if (taskId !== undefined) {
        return `${links.prefix}/?task=${encodeURIComponent(taskId)}`
      }

      if (listed(repoPath)) {
        return assetUrl(repoPath)
      }

      if (repoPath.endsWith('.md')) {
        if (!docs.has(repoPath)) {
          return undefined
        }

        const href = `${links.prefix}/docs/${repoPath.slice(links.docsRoot.length + 1)}`

        return fragment ? `${href}#${fragment}` : href
      }

      return codeHref(repoPath)
    },
  }
}

function placeholder(media: MediaBox): Element {
  return {
    type: 'element',
    tagName: 'span',
    properties:
      media.kind === 'video'
        ? {
            dataMedia: media.kind,
            dataSrc: media.src,
            dataName: media.name,
            dataSize: media.size,
            dataCodeUrl: media.codeUrl,
          }
        : { dataMedia: media.kind, dataName: media.name },
    children: [],
  }
}

function textOf(node: ElementContent): string {
  if (node.type === 'text') {
    return node.value
  }

  return node.type === 'element' ? node.children.map(textOf).join('') : ''
}

function standsAlone(node: Element, source: string): boolean {
  const start = node.position?.start.offset
  const end = node.position?.end.offset

  if (start === undefined || end === undefined) {
    return false
  }

  const lineEnd = source.indexOf('\n', end)

  return aloneOnLine(
    source.slice(source.lastIndexOf('\n', start - 1) + 1, start),
    source.slice(end, lineEnd < 0 ? source.length : lineEnd).replace(/\r$/, ''),
  )
}

function rewriteLinks(resolver: LinkResolver, source: string) {
  return (tree: Root) => {
    visit(tree, 'element', (node, index, parent) => {
      if (!parent || index === undefined) {
        return
      }

      if (node.tagName === 'img') {
        const media = resolver.media(
          String(node.properties.src ?? ''),
          String(node.properties.alt ?? ''),
        )

        if (media.kind === 'image') {
          node.properties.src = media.src
        } else {
          parent.children[index] = placeholder(media)
        }

        return
      }

      if (node.tagName !== 'a' || node.properties.href === undefined) {
        return
      }

      const video = resolver.video(String(node.properties.href), textOf(node))

      if (video && standsAlone(node, source)) {
        parent.children[index] = placeholder(video)

        return SKIP
      }

      const href = resolver.link(String(node.properties.href))

      if (href === undefined) {
        parent.children.splice(index, 1, ...node.children)

        return [SKIP, index]
      }

      node.properties.href = href

      // a file of the Board is not a page of the app
      if (isExternal(href) || href.startsWith('blob:') || href.startsWith(`/api/`)) {
        node.properties.target = '_blank'
        node.properties.rel = ['noreferrer']
      }
    })
  }
}

const longestUnbrokenCode = 48

// runs after the sanitizer, which would strip these classes
function fitTables() {
  return (tree: Root) => {
    visit(tree, 'element', (table, index, parent) => {
      if (table.tagName !== 'table' || !parent || index === undefined) {
        return
      }

      visit(table, 'element', (node) => {
        const [text] = node.children

        if (
          node.tagName === 'code' &&
          text?.type === 'text' &&
          text.value.length <= longestUnbrokenCode
        ) {
          node.properties.className = ['short-code']
        }
      })

      const box: Element = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-scroll'] },
        children: [table],
      }
      parent.children[index] = box

      return SKIP
    })
  }
}

const sanitizeSchema: Schema = {
  ...defaultSchema,
  clobberPrefix: '',
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), 'blob'],
    src: [...(defaultSchema.protocols?.src ?? []), 'data', 'blob'],
  },
  attributes: {
    ...defaultSchema.attributes,
    span: [
      ...(defaultSchema.attributes?.span ?? []),
      'dataMedia',
      'dataSrc',
      'dataName',
      'dataSize',
      'dataCodeUrl',
    ],
    a: [...(defaultSchema.attributes?.a ?? []), ['target', '_blank'], ['rel', 'noreferrer']],
  },
}

const frontMatterBlock = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderFrontMatter(fields: FrontMatterField[]): string {
  if (fields.length === 0) {
    return ''
  }

  const rows = fields
    .map(
      ({ key, value }) =>
        `<div class="flex gap-3"><dt class="shrink-0 text-muted-foreground">${escapeHtml(key)}</dt><dd class="m-0 min-w-0 truncate" title="${escapeHtml(value)}">${escapeHtml(value)}</dd></div>`,
    )
    .join('')

  return `<dl class="front-matter not-prose mb-6 rounded-lg border border-border bg-muted/40 px-3 py-2 font-mono text-xs">${rows}</dl>`
}

export function renderMarkdown(source: string, docPath: string, links: LinkData): string {
  const match = frontMatterBlock.exec(source)
  const body = match ? source.slice(match[0].length) : source
  const html = String(
    unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkRehype)
      .use(rehypeSlug)
      .use(rewriteLinks, linkResolver(links, docPath), body)
      .use(rehypeSanitize, sanitizeSchema)
      .use(fitTables)
      .use(rehypeStringify)
      .processSync(body),
  )

  return match ? renderFrontMatter(frontMatterFields((match[1] ?? '').split(/\r?\n/))) + html : html
}
