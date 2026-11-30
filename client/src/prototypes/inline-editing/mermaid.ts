let counter = 0

export async function renderMermaidInto(
  target: HTMLElement,
  code: string,
  isStale: () => boolean,
): Promise<void> {
  const { default: mermaid } = await import('mermaid')

  if (isStale()) {
    return
  }

  mermaid.initialize({
    startOnLoad: false,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'neutral',
    securityLevel: 'strict',
  })
  const id = `proto-mermaid-${++counter}`

  try {
    const { svg } = await mermaid.render(id, code)

    if (!isStale()) {
      target.innerHTML = svg
    }
  } catch (e) {
    document.getElementById(`d${id}`)?.remove()

    if (!isStale()) {
      target.textContent = e instanceof Error ? e.message : 'Mermaid could not render this block'
    }
  }
}
