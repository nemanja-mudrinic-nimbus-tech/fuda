// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardPathContext } from './boardPath'
import { useBoard } from './queries'
import { createQueryClient } from './queryClient'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function loadBoardAnswering(status: number) {
  const fetch = vi.fn(async () => new Response('{}', { status }))
  vi.stubGlobal('fetch', fetch)
  const client = createQueryClient()
  const { unmount } = renderHook(() => useBoard(), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(
        BoardPathContext,
        { value: '/github/o/r' },
        createElement(QueryClientProvider, { client }, children),
      ),
  })
  await vi.advanceTimersByTimeAsync(30_000)

  return { fetch, unmount }
}

describe('a Board that cannot be loaded', () => {
  it.each([403, 404])(
    'is asked for once, and once per return to the window, when the answer is %i',
    async (status) => {
      const { fetch, unmount } = await loadBoardAnswering(status)
      expect(fetch).toHaveBeenCalledTimes(1)

      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(30_000)
      expect(fetch).toHaveBeenCalledTimes(2)
      unmount()
    },
  )

  it('is retried and polled when the server fails', async () => {
    const { fetch, unmount } = await loadBoardAnswering(502)
    expect(fetch.mock.calls.length).toBeGreaterThan(4)
    unmount()
  })
})
