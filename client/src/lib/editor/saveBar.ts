import { EditorView } from '@codemirror/view'

const panelSelector = '[data-slot="sheet-content"]'

export const aboveSaveBar = EditorView.scrollMargins.of((view) => ({
  bottom:
    view.dom.closest(panelSelector)?.querySelector<HTMLElement>('[data-save-bar]')?.offsetHeight ??
    0,
}))

// The bar lies between the text and Activity. `bottom: 0` holds it while that place is below the
// panel; `top` is needed once the place has been scrolled past, which CSS alone cannot express.
export function pinSaveBar(bar: HTMLElement | null) {
  const panel = bar?.closest<HTMLElement>(panelSelector)
  const text = bar?.previousElementSibling

  if (!bar || !panel || !text || !bar.parentElement) {
    return
  }

  const pin = () => {
    const place = text.getBoundingClientRect().bottom - panel.getBoundingClientRect().top
    const belowFirstScreen = place + panel.scrollTop + bar.offsetHeight > panel.clientHeight
    bar.style.top =
      place < 0 || belowFirstScreen ? `${panel.clientHeight - bar.offsetHeight}px` : ''
  }

  const revealCursor = () => {
    const focused = document.activeElement
    const view = focused instanceof HTMLElement ? EditorView.findFromDOM(focused) : null
    view?.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head) })
  }

  const observer = new ResizeObserver((entries) => {
    pin()

    // the bar appears, or grows a message, after the editor has scrolled to the cursor
    if (entries.some((entry) => entry.target === bar)) {
      revealCursor()
    }
  })
  observer.observe(bar)
  observer.observe(panel)
  observer.observe(bar.parentElement)
  panel.addEventListener('scroll', pin, { passive: true })

  return () => {
    observer.disconnect()
    panel.removeEventListener('scroll', pin)
  }
}
