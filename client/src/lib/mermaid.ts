let counter = 0

export async function renderMermaidSvg(code: string): Promise<string> {
  const { default: mermaid } = await import('mermaid')

  mermaid.initialize({
    startOnLoad: false,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'neutral',
    securityLevel: 'strict',
  })
  const id = `mermaid-${++counter}`

  try {
    return (await mermaid.render(id, code)).svg
  } catch (error) {
    // a failed render leaves its scratch element #d<id> in the document
    document.getElementById(`d${id}`)?.remove()
    throw error
  }
}
