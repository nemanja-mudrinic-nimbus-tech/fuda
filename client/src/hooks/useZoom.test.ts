// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import { resetZoom, useZoom, zoomIn, zoomLevels, zoomOut } from './useZoom'

const script = new DOMParser().parseFromString(html, 'text/html').querySelector('script')!
// The only way to run the page's inline script as it is written.
// oxlint-disable-next-line typescript/no-implied-eval
const beforeFirstPaint = new Function(script.textContent)
const rootSize = () => document.documentElement.style.fontSize

beforeEach(() => {
  localStorage.clear()
  document.documentElement.style.fontSize = ''
  window.matchMedia = () => ({ matches: false }) as MediaQueryList
})

describe('zoom', () => {
  it('steps through the levels and stops at both limits', () => {
    const { result } = renderHook(useZoom)
    const seen = [result.current.zoom]

    for (let i = 0; i < 4; i++) {
      act(zoomIn)
      seen.push(result.current.zoom)
    }

    expect(seen).toEqual([100, 110, 125, 150, 150])
    expect(result.current.canZoomIn).toBe(false)
    expect(rootSize()).toBe('150%')

    for (let i = 0; i < 6; i++) {
      act(zoomOut)
    }

    expect(result.current.zoom).toBe(80)
    expect(result.current.canZoomOut).toBe(false)
    expect(localStorage.getItem('fuda-zoom')).toBe('80')
  })

  it('returns to 100% and forgets the stored level on reset', () => {
    act(zoomIn)
    act(resetZoom)
    expect(rootSize()).toBe('')
    expect(localStorage.getItem('fuda-zoom')).toBeNull()
  })

  it('follows a zoom change made in another tab', () => {
    const { result } = renderHook(useZoom)

    localStorage.setItem('fuda-zoom', '150')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'fuda-zoom' }))
    })
    expect(result.current.zoom).toBe(150)
    expect(rootSize()).toBe('150%')

    localStorage.clear()
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    expect(result.current.zoom).toBe(100)
    expect(rootSize()).toBe('')
  })

  it.each([null, '', 'large', '95', '1000'])('reads a stored %s as 100%%', (stored) => {
    if (stored !== null) {
      localStorage.setItem('fuda-zoom', stored)
    }

    expect(renderHook(useZoom).result.current.zoom).toBe(100)
    beforeFirstPaint()
    expect(rootSize()).toBe('')
  })

  it.each(zoomLevels)('shows a stored %s%% before the first paint', (level) => {
    localStorage.setItem('fuda-zoom', String(level))
    beforeFirstPaint()
    expect(rootSize()).toBe(level === 100 ? '' : `${level}%`)
  })
})
