import { focusManager, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isRefusal } from './api'

// React Query only hears visibilitychange, which does not fire on a return to a window that stayed in sight.
focusManager.setEventListener((onFocusChange) => {
  const listener = () => onFocusChange()
  window.addEventListener('visibilitychange', listener)
  window.addEventListener('focus', listener)

  return () => {
    window.removeEventListener('visibilitychange', listener)
    window.removeEventListener('focus', listener)
  }
})

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (failures, error) => !isRefusal(error) && failures < 3,
      },
    },
    queryCache: new QueryCache({
      onError: (error) => {
        if (!isRefusal(error)) {
          toast.error('Could not load data', { id: 'load-error', description: error.message })
        }
      },
    }),
  })
}
