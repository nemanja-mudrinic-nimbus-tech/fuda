import { Editor, type Extensions } from '@tiptap/core'
import CodeBlock from '@tiptap/extension-code-block'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { resolveAsset } from './assets'
import { splitFrontMatter } from './frontMatter'
import { renderMermaidInto } from './mermaid'

const MermaidCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ({ node: initial }) => {
      const dom = document.createElement('div')
      const pre = document.createElement('pre')
      const code = document.createElement('code')
      const preview = document.createElement('div')
      pre.append(code)
      preview.contentEditable = 'false'
      preview.className = 'mermaid-diagram'
      dom.append(pre, preview)
      let language = ''
      let version = 0
      let timer = 0

      const draw = (node: typeof initial) => {
        language = (node.attrs.language as string | null) ?? ''
        code.className = language ? `language-${language}` : ''
        window.clearTimeout(timer)
        const mine = ++version

        if (language !== 'mermaid') {
          preview.replaceChildren()

          return
        }

        timer = window.setTimeout(() => {
          void renderMermaidInto(preview, node.textContent, () => mine !== version)
        }, 400)
      }

      draw(initial)

      return {
        dom,
        contentDOM: code,
        update: (node) => {
          if (node.type !== initial.type) {
            return false
          }

          draw(node)

          return true
        },
        destroy: () => {
          version++
          window.clearTimeout(timer)
        },
        ignoreMutation: (mutation) => !code.contains(mutation.target),
      }
    }
  },
})

export function createWysiwygExtensions({
  docPath,
  mermaid,
}: {
  docPath: string
  mermaid: boolean
}): Extensions {
  return [
    StarterKit.configure({ codeBlock: false }),
    mermaid ? MermaidCodeBlock : CodeBlock,
    Image.extend({
      renderHTML({ HTMLAttributes }) {
        return [
          'img',
          { ...HTMLAttributes, src: resolveAsset(String(HTMLAttributes.src), docPath) },
        ]
      },
    }),
    Table,
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({ nested: true }),
    Markdown,
  ]
}

export function createWysiwygEditor(
  source: string,
  options: { docPath: string; mermaid: boolean; element?: HTMLElement },
): { editor: Editor; head: string } {
  const { head, body } = splitFrontMatter(source)
  const editor = new Editor({
    element: options.element,
    extensions: createWysiwygExtensions(options),
    content: body,
    contentType: 'markdown',
  })

  return { editor, head }
}

export function serializeWysiwyg(editor: Editor, head: string): string {
  return head + editor.getMarkdown()
}
