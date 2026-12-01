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
    document.getElementById(`d${id}`)?.remove()
    throw error
  }
}
