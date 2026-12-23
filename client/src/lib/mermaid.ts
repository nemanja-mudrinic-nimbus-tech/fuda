let counter = 0

// Mermaid sizes a diagram in px; in rem it follows the zoom without being drawn again.
export function sizeInRem(svg: string): string {
  return svg.replace(
    /^(<svg\b[^>]*?max-width:\s*)([\d.]+)px/,
    (_, start: string, px: string) => `${start}${Number(px) / 16}rem`,
  )
}

export async function renderMermaidSvg(code: string): Promise<string> {
  const { default: mermaid } = await import('mermaid')

  mermaid.initialize({
    startOnLoad: false,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'neutral',
    securityLevel: 'strict',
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
