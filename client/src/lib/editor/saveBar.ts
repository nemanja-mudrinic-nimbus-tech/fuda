import { EditorView } from '@codemirror/view'

// `bottom: 0` holds the bar while its place below the text is under the panel; `top` is needed once
// that place has been scrolled past, which CSS alone cannot express.
export function pinnedTop(
  textEnd: number,
  scrollTop: number,
  panelHeight: number,
  barHeight: number,
): number | undefined {
  const belowFirstScreen = textEnd + scrollTop + barHeight > panelHeight

  return textEnd < 0 || belowFirstScreen ? panelHeight - barHeight : undefined
}

export function coversCursor(
  cursor: { top: number; bottom: number },
  barTop: number,
  panelBottom: number,
): boolean {
  return cursor.bottom > barTop && cursor.top < panelBottom
}

export function pinSaveBar(panel: HTMLElement, text: HTMLElement, bar: HTMLElement) {
  const pin = () => {
    const top = pinnedTop(
      text.getBoundingClientRect().bottom - panel.getBoundingClientRect().top,
      panel.scrollTop,
      panel.clientHeight,
      bar.offsetHeight,
    )
    bar.style.top = top === undefined ? '' : `${top}px`
  }

  const revealCursor = () => {
    const view = EditorView.findFromDOM(text)

    if (!view?.hasFocus) {
      return
    }

    const { head } = view.state.selection.main
    const cursor = view.coordsAtPos(head)

    if (
      cursor &&
      coversCursor(cursor, bar.getBoundingClientRect().top, panel.getBoundingClientRect().bottom)
    ) {
      view.dispatch({ effects: EditorView.scrollIntoView(head) })
    }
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
  observer.observe(text)
  // the whole body: in a narrow panel the metadata above the text moves it when it grows
  observer.observe(text.parentElement!.parentElement!)
  panel.addEventListener('scroll', pin, { passive: true })

  return () => {
    observer.disconnect()
    panel.removeEventListener('scroll', pin)
  }
}
