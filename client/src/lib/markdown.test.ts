import { describe, expect, it } from 'vitest'
import { noLinks, renderMarkdown, type LinkData } from './markdown'

const links: LinkData = {
  prefix: '',
  docsRoot: 'docs',
  docs: ['docs/board/TASKS.md', 'docs/runbooks/deploy.md'],
  assets: ['docs/board/assets/flow.png', 'docs/board/media/demo.mp4'],
  videos: { 'docs/board/media/demo.mp4': 3 * 1024 * 1024 },
  mediaFolder: 'docs/board/media',
  tasks: { 'docs/board/tasks/SS-2-x.md': 'SS-2' },
  codeUrl: 'https://git.example/blob/develop/{path}',
}

const taskPath = 'docs/board/tasks/SS-1.md'

describe('links', () => {
  it('rewrites links to Docs, Tasks, code and the web, and unwraps the rest', () => {
    const source = [
      '[rules](../TASKS.md)',
      '[deploy](../../runbooks/deploy.md#steps)',
      '[task](SS-2-x.md)',
      '[code](../../../api/main.go)',
      '[gone](../missing.md)',
      '[web](https://example.com)',
      '[outside](../../../../etc/passwd)',
    ].join('\n\n')

    const html = renderMarkdown(source, taskPath, links)

    expect(html).toContain('<a href="/docs/board/TASKS.md">rules</a>')
    expect(html).toContain('<a href="/docs/runbooks/deploy.md#steps">deploy</a>')
    expect(html).toContain('<a href="/?task=SS-2">task</a>')
    expect(html).toContain(
      '<a href="https://git.example/blob/develop/api/main.go" target="_blank" rel="noreferrer">code</a>',
    )
    expect(html).toContain('<p>gone</p>')
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noreferrer">web</a>')
    expect(html).toContain('<p>outside</p>')
  })

  it('drops code links when the board has no code host', () => {
    expect(renderMarkdown('[code](../main.go)', 'docs/x.md', noLinks)).not.toContain('<a ')
  })

  it('prefixes Doc and Task links with the board path', () => {
    const html = renderMarkdown('[rules](../TASKS.md) [task](SS-2-x.md)', taskPath, {
      ...links,
      prefix: '/github/acme/board',
    })

    expect(html).toContain('href="/github/acme/board/docs/board/TASKS.md"')
    expect(html).toContain('href="/github/acme/board/?task=SS-2"')
  })

  it('keeps anchors, mailto and guide links', () => {
    const html = renderMarkdown(
      '[a](#top) [m](mailto:a@b.c) [g](/guide/overview)',
      'docs/x.md',
      noLinks,
    )

    expect(html).toContain('href="#top"')
    expect(html).toContain('href="mailto:a@b.c"')
    expect(html).toContain('href="/guide/overview"')
  })

  it('resolves reference-style links like inline ones', () => {
    const html = renderMarkdown('[rules][r]\n\n[r]: ../TASKS.md', taskPath, links)

    expect(html).toContain('<a href="/docs/board/TASKS.md">rules</a>')
  })

  it('does not follow a javascript: link', () => {
    const html = renderMarkdown('[x](javascript:alert(1))', 'docs/x.md', noLinks)

    expect(html).not.toContain('javascript:')
  })
})

describe('images', () => {
  it('points known images at the file route, keeps web and data images, boxes unknown ones', () => {
    const source = [
      '![flow](../assets/flow.png)',
      '![gone](missing.png)',
      '![web](https://x.test/a.png)',
      '![inline](data:image/png;base64,AAAA)',
      '[file](../assets/flow.png)',
    ].join('\n\n')

    const html = renderMarkdown(source, taskPath, links)

    expect(html).toContain(
      '<img src="/api/files?path=docs%2Fboard%2Fassets%2Fflow.png" alt="flow">',
    )
    expect(html).toContain('<img src="https://x.test/a.png" alt="web">')
    expect(html).toContain('<img src="data:image/png;base64,AAAA" alt="inline">')
    expect(html).toContain(
      '<a href="/api/files?path=docs%2Fboard%2Fassets%2Fflow.png" target="_blank" rel="noreferrer">file</a>',
    )
    expect(html).toContain('<span data-media="missing" data-name="gone"></span>')
    expect(html).not.toContain('missing.png')
  })

  it.each([
    ['as an image', '![demo](../media/demo.mp4)'],
    ['as a link alone on its line', '[demo](../media/demo.mp4)'],
    ['as a list item', '- [demo](../media/demo.mp4)'],
    ['inside a quote', '> [demo](../media/demo.mp4)'],
    ['as a line of a paragraph', 'Watch:\n[demo](../media/demo.mp4)\nthen reply'],
  ])('shows a player for a video %s', (_how, source) => {
    const html = renderMarkdown(source, taskPath, links)

    expect(html).toContain('data-media="video"')
    expect(html).toContain('data-src="/api/files?path=docs%2Fboard%2Fmedia%2Fdemo.mp4"')
    expect(html).toContain('data-size="3145728"')
    expect(html).toContain(
      'data-code-url="https://git.example/blob/develop/docs/board/media/demo.mp4"',
    )
  })

  it.each([
    'Watch [demo](../media/demo.mp4) first.',
    '[demo](../media/demo.mp4) shows it',
    '| [demo](../media/demo.mp4) |\n| --- |',
  ])('keeps a video link in the middle of a line a link: %s', (source) => {
    const html = renderMarkdown(source, taskPath, links)

    expect(html).not.toContain('data-media')
    expect(html).toContain('<a href="/api/files?path=docs%2Fboard%2Fmedia%2Fdemo.mp4"')
  })

  it('keeps a video link out of the docs folder a link to the code host', () => {
    const html = renderMarkdown('[demo](../../../src/demo.mp4)', taskPath, links)

    expect(html).not.toContain('data-media')
    expect(html).toContain('<a href="https://git.example/blob/develop/src/demo.mp4"')
  })

  it('shows the files of a Draft from the browser', () => {
    const added = { 'docs/board/media/new.webp': { url: 'blob:abc', size: 1 } }
    const html = renderMarkdown('![new](../media/new.webp)', taskPath, { ...links, added })

    expect(html).toContain('<img src="blob:abc" alt="new">')
  })
})

describe('sanitizer', () => {
  it('strips raw HTML and scripts', () => {
    const html = renderMarkdown(
      '<script>alert(1)</script>\n\nhello <img src=x onerror=alert(1)> <b onclick="x()">bold</b>',
      'docs/x.md',
      noLinks,
    )

    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('onclick')
    expect(html).toContain('hello')
  })

  it('keeps the mermaid language class on code blocks', () => {
    const html = renderMarkdown('```mermaid\nflowchart LR\n  A --> B\n```\n', 'docs/x.md', noLinks)

    expect(html).toContain('<code class="language-mermaid">')
  })
})

describe('markdown features', () => {
  it('renders inline markup inside table cells', () => {
    const html = renderMarkdown(
      '| a | b |\n| - | - |\n| **bold** | `code` and [x](https://example.com) |\n',
      'docs/x.md',
      noLinks,
    )

    expect(html).toContain('<td><strong>bold</strong></td>')
    expect(html).toContain('<code class="short-code">code</code>')
    expect(html).toContain('href="https://example.com"')
  })

  it('puts each table in its own scroll box', () => {
    const table = '| a |\n| - |\n| b |\n'
    const html = renderMarkdown(
      `${table}\ntext\n\n> ${table.replaceAll('\n', '\n> ')}`,
      'docs/x.md',
      noLinks,
    )

    expect(html.match(/<div class="table-scroll"><table>/g)).toHaveLength(2)
    expect(html.match(/<\/table><\/div>/g)).toHaveLength(2)
  })

  it('keeps inline code of up to 48 characters in a table on one line', () => {
    const short = 'a'.repeat(48)
    const long = 'b'.repeat(49)
    const html = renderMarkdown(
      `| \`${short}\` |\n| - |\n| \`${long}\` |\n\n\`outside\`\n`,
      'docs/x.md',
      noLinks,
    )

    expect(html).toContain(`<code class="short-code">${short}</code>`)
    expect(html).toContain(`<code>${long}</code>`)
    expect(html).toContain('<p><code>outside</code></p>')
  })

  it('gives headings anchor ids', () => {
    expect(renderMarkdown('## Done when', 'docs/x.md', noLinks)).toContain('<h2 id="done-when">')
  })

  it('renders task list checkboxes', () => {
    expect(renderMarkdown('- [x] done\n- [ ] todo', 'docs/x.md', noLinks)).toContain(
      '<input type="checkbox" checked disabled>',
    )
  })

  describe('front matter', () => {
    const render = (source: string) => renderMarkdown(source, 'docs/x.md', noLinks)

    it('shows a leading block as key and value rows, not a rule and heading', () => {
      const html = render('---\nstatus: accepted\nlabels:\n  - a\n  - b\n---\n# Title\n')

      expect(html).toContain('class="front-matter')
      expect(html).toContain('>status</dt>')
      expect(html).toContain('>accepted</dd>')
      expect(html).toContain('>a, b</dd>')
      expect(html).not.toContain('<hr')
      expect(html).not.toContain('<h2')
      expect(html).toContain('<h1 id="title">Title</h1>')
    })

    it('escapes markup in the fields', () => {
      const html = render('---\nnote: "<script>x</script>"\n---\n')

      expect(html).not.toContain('<script>')
      expect(html).toContain('&lt;script&gt;')
    })

    it('shows nothing for an empty block and no rule', () => {
      const html = render('---\n---\n# T\n')

      expect(html).not.toContain('front-matter')
      expect(html).not.toContain('<hr')
    })

    it('leaves a doc without front matter alone', () => {
      expect(render('# Title\n')).toBe('<h1 id="title">Title</h1>')
    })

    it('leaves an unclosed block alone', () => {
      const html = render('---\nstatus: accepted\n')

      expect(html).not.toContain('front-matter')
      expect(html).toContain('<hr')
    })

    it('keeps a rule later in the body', () => {
      const html = render('---\na: 1\n---\ntext\n\n---\n\nmore\n')

      expect(html).toContain('front-matter')
      expect(html).toContain('<hr')
    })
  })
})
