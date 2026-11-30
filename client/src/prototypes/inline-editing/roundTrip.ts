import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { livePreview } from './livePreview'
import { defaultValueCtx, Editor, editorViewCtx, rootCtx, serializerCtx } from '@milkdown/kit/core'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { splitFrontMatter } from './frontMatter'
import { markdownSource, sourceExtensions } from './sourceExtensions'
import { createWysiwygEditor, serializeWysiwyg } from './wysiwyg'

export type SampleEdit = { after: string; insert: string }

export const sampleEdits: Record<string, SampleEdit> = {
  'realistic.md': { after: 'every save', insert: ' often' },
  'table.md': { after: 'A short paragraph', insert: ' (edited)' },
  'mermaid.md': { after: 'Intro paragraph', insert: ' (edited)' },
  'nested-lists.md': { after: 'Third bullet', insert: ' edited' },
  'front-matter.md': { after: 'Body paragraph', insert: ' (edited)' },
  'links.md': { after: 'only mentioned', insert: ' (edited)' },
  'image.md': { after: 'Text between images', insert: ' (edited)' },
  'long-paragraph.md': { after: 'This is one very long paragraph', insert: ' (edited)' },
  'trailing-newlines.md': { after: 'The file ends', insert: ' (edited)' },
  'no-final-newline.md': { after: 'The file does not end', insert: ' (edited)' },
  'quirks.md': { after: 'Three blank lines above', insert: ' (edited)' },
  'crlf.md': { after: 'The second paragraph', insert: ' (edited)' },
}

export type StyleAdapter = {
  name: string
  roundTrip: (source: string, docPath: string) => Promise<string>
  edit: (source: string, docPath: string, edit: SampleEdit) => Promise<string>
}

function insertionPoint(text: string, edit: SampleEdit): number {
  const index = text.indexOf(edit.after)

  if (index === -1 || text.indexOf(edit.after, index + 1) !== -1) {
    throw new Error(`"${edit.after}" must appear exactly once`)
  }

  return index + edit.after.length
}

export const tiptapAdapter: StyleAdapter = {
  name: 'wysiwyg-tiptap',
  roundTrip: (source, docPath) => {
    const { editor, head } = createWysiwygEditor(source, { docPath, mermaid: false })
    const out = serializeWysiwyg(editor, head)
    editor.destroy()

    return Promise.resolve(out)
  },
  edit: (source, docPath, edit) => {
    const { editor, head } = createWysiwygEditor(source, { docPath, mermaid: false })
    let target = -1
    editor.state.doc.descendants((node, pos) => {
      const index = node.isText ? (node.text?.indexOf(edit.after) ?? -1) : -1

      if (target === -1 && index !== -1) {
        target = pos + index + edit.after.length
      }
    })

    if (target === -1) {
      throw new Error(`"${edit.after}" is not inside one text node`)
    }

    editor.view.dispatch(editor.state.tr.insertText(edit.insert, target))
    const out = serializeWysiwyg(editor, head)
    editor.destroy()

    return Promise.resolve(out)
  },
}

export const milkdownAdapter: StyleAdapter = {
  name: 'wysiwyg-milkdown',
  roundTrip: async (source) => {
    const { head, body } = splitFrontMatter(source)
    const { editor, serialize } = await openMilkdown(body)
    const out = head + serialize()
    await editor.destroy()

    return out
  },
  edit: async (source, _docPath, edit) => {
    const { head, body } = splitFrontMatter(source)
    const { editor, view, serialize } = await openMilkdown(body)
    let target = -1
    view.state.doc.descendants((node, pos) => {
      const index = node.isText ? (node.text?.indexOf(edit.after) ?? -1) : -1

      if (target === -1 && index !== -1) {
        target = pos + index + edit.after.length
      }
    })

    if (target === -1) {
      throw new Error(`"${edit.after}" is not inside one text node`)
    }

    view.dispatch(view.state.tr.insertText(edit.insert, target))
    const out = head + serialize()
    await editor.destroy()

    return out
  },
}

async function openMilkdown(markdownBody: string) {
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, document.createElement('div'))
      ctx.set(defaultValueCtx, markdownBody)
    })
    .use(commonmark)
    .use(gfm)
    .create()
  const view = editor.action((ctx) => ctx.get(editorViewCtx))
  const serialize = () =>
    editor.action((ctx) => ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc))

  return { editor, view, serialize }
}

function codeMirrorAdapter(name: string, withLivePreview: boolean): StyleAdapter {
  const open = (source: string, docPath: string) => {
    const extensions = withLivePreview
      ? [...markdownSource(source), livePreview(docPath)]
      : sourceExtensions(source)

    return new EditorView({
      parent: document.createElement('div'),
      state: EditorState.create({ doc: source, extensions }),
    })
  }

  return {
    name,
    roundTrip: (source, docPath) => {
      const view = open(source, docPath)
      const out = view.state.sliceDoc()
      view.destroy()

      return Promise.resolve(out)
    },
    edit: (source, docPath, edit) => {
      const view = open(source, docPath)
      const at = insertionPoint(view.state.doc.toString(), edit)
      view.dispatch({ changes: { from: at, insert: edit.insert } })
      const out = view.state.sliceDoc()
      view.destroy()

      return Promise.resolve(out)
    },
  }
}

export const liveAdapter = codeMirrorAdapter('live-preview-codemirror', true)

export const sourceAdapter = codeMirrorAdapter('click-to-source-codemirror', false)
