// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.useFakeTimers()
  window.history.replaceState(null, '', '/github/o/r/')
  vi.resetModules()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function requestsForBoardAnswering(status: number) {
  const fetch = vi.fn(async () => new Response('{}', { status }))
  vi.stubGlobal('fetch', fetch)
  const { createQueryClient } = await import('./queryClient')
  const { useBoard } = await import('./queries')
  const client = createQueryClient()
  const { unmount } = renderHook(() => useBoard(), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children),
  })
  await vi.advanceTimersByTimeAsync(30_000)
  unmount()

  return fetch.mock.calls.length
}

describe('a Board that cannot be loaded', () => {
  it.each([403, 404])('is asked for once when the answer is %i', async (status) => {
    expect(await requestsForBoardAnswering(status)).toBe(1)
  })

  it('is retried and polled when the server fails', async () => {
    expect(await requestsForBoardAnswering(502)).toBeGreaterThan(4)
  })
})
