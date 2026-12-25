// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { noLinks, type LinkData } from '../markdown'
import { livePreview } from './livePreview'
import { markdownSource } from './markdownSource'

const links: LinkData = {
  ...noLinks,
  docsRoot: 'docs',
  assets: ['docs/shot.webp', 'docs/demo.mp4'],
  videos: { 'docs/demo.mp4': 1024 },
}
let view: EditorView | undefined

function open(doc: string) {
  view = new EditorView({
    parent: document.body,
    doc,
    extensions: [
      ...markdownSource(doc),
      livePreview({ docPath: 'docs/guide.md', links: () => links, openLink() {} }),
    ],
  })

  return view
}

afterEach(() => view?.destroy())

describe('a Media file with the cursor on its Markdown', () => {
  it.each([
    ['image', '![shot](shot.webp)', 'img[alt="shot"]'],
    ['video', '[demo](demo.mp4)', '.cm-lp-media button'],
  ])('shows the %s and its Markdown', async (_kind, source, media) => {
    const editor = open(`Text\n\n${source}`)
    expect(editor.contentDOM.querySelector(media)).not.toBeNull()
    expect(editor.contentDOM.textContent).not.toContain(source)

    editor.focus()
    editor.dispatch({ selection: { anchor: 6 } })

    // the editor reports its focus with a delay
    await vi.waitFor(() => expect(editor.contentDOM.textContent).toContain(source))
    expect(editor.contentDOM.querySelector(media)).not.toBeNull()
  })
})
