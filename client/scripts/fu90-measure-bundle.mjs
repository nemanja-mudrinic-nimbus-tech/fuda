import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const tmp = path.join(root, 'node_modules/.tmp/fu90')
mkdirSync(tmp, { recursive: true })

const proto = path.join(root, 'src/prototypes/inline-editing')

writeFileSync(
  path.join(tmp, 'current-editor.ts'),
  "import MDEditor from '@uiw/react-md-editor/nohighlight'\nimport '@uiw/react-md-editor/markdown-editor.css'\nexport default MDEditor\n",
)
writeFileSync(
  path.join(tmp, 'milkdown.ts'),
  [
    "import { Editor } from '@milkdown/kit/core'",
    "import { commonmark } from '@milkdown/kit/preset/commonmark'",
    "import { gfm } from '@milkdown/kit/preset/gfm'",
    'export default () => Editor.make().use(commonmark).use(gfm).create()',
  ].join('\n'),
)

const entries = {
  'current editor (@uiw/react-md-editor)': path.join(tmp, 'current-editor.ts'),
  'WYSIWYG TipTap': path.join(proto, 'WysiwygEditor.tsx'),
  'Live preview CodeMirror': path.join(proto, 'LivePreviewEditor.tsx'),
  'Click to source CodeMirror': path.join(proto, 'ClickToSourceEditor.tsx'),
  'WYSIWYG Milkdown (reference)': path.join(tmp, 'milkdown.ts'),
}

const external = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  'mermaid',
  '@tanstack/react-router',
  /^@\/components\/molecules\/RichContent/,
  /^@\/lib\//,
]

const rows = []

for (const [name, entry] of Object.entries(entries)) {
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [react()],
    resolve: { alias: { '@': path.join(root, 'src') } },
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ['es'], fileName: 'out' },
      rollupOptions: { external },
    },
  })
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
  let js = 0
  let jsGzip = 0
  let css = 0
  let cssGzip = 0

  for (const file of outputs) {
    const bytes = Buffer.from(file.type === 'chunk' ? file.code : file.source)
    const gzipped = gzipSync(bytes).length

    if (file.fileName.endsWith('.css')) {
      css += bytes.length
      cssGzip += gzipped
    } else if (file.fileName.endsWith('.js')) {
      js += bytes.length
      jsGzip += gzipped
    }
  }

  rows.push({ name, js, jsGzip, css, cssGzip })
}

const kb = (n) => (n / 1024).toFixed(1)

console.log('| Bundle (minified, mermaid/react excluded) | JS | JS gzip | CSS | CSS gzip |')
console.log('| --- | ---: | ---: | ---: | ---: |')

for (const row of rows) {
  console.log(
    `| ${row.name} | ${kb(row.js)} kB | ${kb(row.jsGzip)} kB | ${kb(row.css)} kB | ${kb(row.cssGzip)} kB |`,
  )
}
