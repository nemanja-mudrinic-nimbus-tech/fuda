import { QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isRefusal } from './api'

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
