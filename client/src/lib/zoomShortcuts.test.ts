// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { zoomWithKeysInDesktopApp } from './zoomShortcuts'

function press(key: string, modifiers: KeyboardEventInit = { metaKey: true }) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
  window.dispatchEvent(event)

  return { zoom: localStorage.getItem('fuda-zoom'), taken: event.defaultPrevented }
}

beforeEach(() => localStorage.clear())

describe('zoom shortcuts', () => {
  it('leave the keys to the browser on the web, and zoom once the desktop app is ready', () => {
    zoomWithKeysInDesktopApp()
    expect(press('+')).toEqual({ zoom: null, taken: false })

    window.dispatchEvent(new Event('wails:runtime-config-ready'))

    expect(press('+')).toEqual({ zoom: '110', taken: true })
    expect(press('=', { ctrlKey: true })).toEqual({ zoom: '125', taken: true })
    expect(press('-')).toEqual({ zoom: '110', taken: true })
    expect(press('0')).toEqual({ zoom: null, taken: true })
    expect(press('+', {})).toEqual({ zoom: null, taken: false })
  })
})
