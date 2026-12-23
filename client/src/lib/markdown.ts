import { type FrontMatterField, frontMatterFields } from './frontMatter'
import type { Element, ElementContent, Root } from 'hast'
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
  tasks: Record<string, string>
  codeUrl: string
}

export const noLinks: LinkData = {
  prefix: '',
  docsRoot: '',
  docs: [],
  assets: [],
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

export type LinkResolver = {
  link: (dest: string) => string | undefined
  image: (dest: string) => string | undefined
}

export function linkResolver(links: LinkData, docPath: string): LinkResolver {
  const docs = new Set(links.docs)
  const assets = new Set(links.assets)
  const dir = dirOf(docPath)
  const assetUrl = (repoPath: string) =>
    `/api${links.prefix}/files?path=${encodeURIComponent(repoPath)}`

  return {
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

      if (assets.has(repoPath)) {
        return assetUrl(repoPath)
      }

      if (repoPath.endsWith('.md')) {
        if (!docs.has(repoPath)) {
          return undefined
        }

        const href = `${links.prefix}/docs/${repoPath.slice(links.docsRoot.length + 1)}`

        return fragment ? `${href}#${fragment}` : href
      }

      if (links.codeUrl === '' || repoPath.startsWith('..')) {
        return undefined
      }

      return links.codeUrl.replace('{path}', repoPath.split('/').map(encodeURIComponent).join('/'))
    },
    image(dest) {
      if (isExternal(dest) || dest.startsWith('data:') || dest.startsWith('/')) {
        return dest
      }

      const repoPath = repoPathOf(splitFragment(dest)[0], dir)

      return assets.has(repoPath) ? assetUrl(repoPath) : undefined
    },
  }
}

function rewriteLinks(resolver: LinkResolver) {
  return (tree: Root) => {
    visit(tree, 'element', (node, index, parent) => {
      if (!parent || index === undefined) {
        return
      }

      if (node.tagName === 'img') {
        const src = resolver.image(String(node.properties.src ?? ''))

        if (src === undefined) {
          parent.children.splice(index, 1)

          return [SKIP, index]
        }

        node.properties.src = src

        return
      }

      if (node.tagName !== 'a' || node.properties.href === undefined) {
        return
      }

      const href = resolver.link(String(node.properties.href))

      if (href === undefined) {
        parent.children.splice(index, 1, ...node.children)

        return [SKIP, index]
      }

      node.properties.href = href

      if (isExternal(href)) {
        node.properties.target = '_blank'
        node.properties.rel = ['noreferrer']
      }
    })
  }
}

const longestUnbrokenCode = 24

function textOf(node: ElementContent): string {
  if (node.type === 'element') {
    return node.children.map(textOf).join('')
  }

  return node.type === 'text' ? node.value : ''
}

// runs after the sanitizer, which would strip these classes
function fitTables() {
  return (tree: Root) => {
    visit(tree, 'element', (table, index, parent) => {
      if (table.tagName !== 'table' || !parent || index === undefined) {
        return
      }

      visit(table, 'element', (node) => {
        if (node.tagName === 'code' && textOf(node).length <= longestUnbrokenCode) {
          node.properties.className = ['whitespace-nowrap']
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
    src: [...(defaultSchema.protocols?.src ?? []), 'data'],
  },
  attributes: {
    ...defaultSchema.attributes,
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
      .use(rewriteLinks, linkResolver(links, docPath))
      .use(rehypeSanitize, sanitizeSchema)
      .use(fitTables)
      .use(rehypeStringify)
      .processSync(body),
  )

  return match ? renderFrontMatter(frontMatterFields((match[1] ?? '').split(/\r?\n/))) + html : html
}
