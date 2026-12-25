let counter = 0

// Mermaid has twelve slice colours and starts over after them.
const sliceStatuses = [
  'in-progress',
  'testing',
  'in-review',
  'validated',
  'merged',
  'backlog',
  'done',
  'other',
  'in-progress',
  'testing',
  'in-review',
  'validated',
]

// Mermaid sizes a diagram in px; in rem it follows the zoom without being drawn again.
export function sizeInRem(svg: string): string {
  return svg.replace(
    /^(<svg\b[^>]*?max-width:\s*)([\d.]+)px/,
    (_, start: string, px: string) => `${start}${Number(px) / 16}rem`,
  )
}

// Mermaid's own dark theme draws boxes in almost the colour of the page. It cannot read CSS
// variables, so they are resolved here.
function darkTheme() {
  const style = getComputedStyle(document.documentElement)
  const color = (token: string) => style.getPropertyValue(token).trim()

  return {
    theme: 'base' as const,
    themeVariables: {
      darkMode: true,
      background: color('--page'),
      primaryColor: color('--card'),
      primaryTextColor: color('--foreground'),
      primaryBorderColor: color('--diagram-edge'),
      secondaryColor: color('--muted'),
      tertiaryColor: color('--background'),
      lineColor: color('--muted-foreground'),
      textColor: color('--foreground'),
      edgeLabelBackground: color('--page'),
      noteBkgColor: color('--muted'),
      noteTextColor: color('--foreground'),
      noteBorderColor: color('--diagram-edge'),
      doneTaskBkgColor: color('--muted'),
      doneTaskBorderColor: color('--diagram-edge'),
      ...Object.fromEntries(
        sliceStatuses.map((status, at) => [`pie${at + 1}`, color(`--status-${status}`)]),
      ),
      // the labels sit on the slices: dark on the full status colour is readable
      pieOpacity: '1',
      pieSectionTextColor: color('--page'),
    },
  }
}

// Mermaid sizes its boxes by measuring the text, so the font has to be there first. A font file
// that cannot be fetched must not stop the diagram: it is then drawn in the fallback font.
async function diagramFontReady(fontFamily: string, code: string): Promise<void> {
  await Promise.allSettled(
    ['', 'italic '].map((style) => document.fonts.load(`${style}16px ${fontFamily}`, code)),
  )
}

export async function renderMermaidSvg(code: string): Promise<string> {
  const { fontFamily } = getComputedStyle(document.documentElement)
  const [{ default: mermaid }] = await Promise.all([
    import('mermaid'),
    diagramFontReady(fontFamily, code),
  ])

  mermaid.initialize({
    fontFamily,
    startOnLoad: false,
    securityLevel: 'strict',
    ...(document.documentElement.classList.contains('dark') ? darkTheme() : { theme: 'neutral' }),
  })
  const id = `mermaid-${++counter}`

  try {
    return sizeInRem((await mermaid.render(id, code)).svg)
  } catch (error) {
    // a failed render leaves its scratch element #d<id> in the document
    document.getElementById(`d${id}`)?.remove()
    throw error
  }
}
