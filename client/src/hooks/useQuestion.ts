import { useState } from 'react'

export function useQuestion<T>() {
  const [{ about, open }, setAsked] = useState<{ about?: T; open: boolean }>({ open: false })
  const [actions] = useState(() => {
    let settle: ((yes: boolean) => void) | undefined
    const close = () => setAsked((last) => (last.open ? { ...last, open: false } : last))

    return {
      ask: (about: T) =>
        new Promise<boolean>((resolve) => {
          settle = resolve
          setAsked({ about, open: true })
        }),
      answer: (yes: boolean) => {
        close()
        settle?.(yes)
      },
      // the replaced question must stay unanswered for good: after Back, every answer the history
      // gets moves it again
      dismiss: () => {
        settle = undefined
        close()
      },
    }
  })

  return { about, open, ...actions }
}
