// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SettingsMenu } from './SettingsMenu'

beforeEach(() => {
  window.matchMedia = () =>
    ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  localStorage.clear()
  document.documentElement.removeAttribute('style')
  document.documentElement.className = ''
})

afterEach(cleanup)

async function openSettings() {
  render(<SettingsMenu />)
  await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const themeChoice = (name: string) => screen.getByRole('radio', { name })

describe('SettingsMenu', () => {
  it('marks the current theme and applies the chosen one', async () => {
    await openSettings()
    expect(themeChoice('System').getAttribute('aria-checked')).toBe('true')

    await userEvent.click(themeChoice('Dark'))
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    await userEvent.click(themeChoice('Dark'))
    expect(themeChoice('Dark').getAttribute('aria-checked')).toBe('true')
    expect(localStorage.getItem('fuda-theme')).toBe('dark')
  })

  it('zooms while staying open, and disables what cannot go further', async () => {
    await openSettings()
    expect(button('Reset').disabled).toBe(true)

    for (let i = 0; i < 3; i++) {
      await userEvent.click(button('Zoom in'))
    }

    expect(screen.getByText('150%')).toBeTruthy()
    expect(button('Zoom in').disabled).toBe(true)

    await userEvent.click(button('Reset'))
    await userEvent.click(button('Zoom out'))
    await userEvent.click(button('Zoom out'))
    expect(screen.getByText('80%')).toBeTruthy()
    expect(button('Zoom out').disabled).toBe(true)
  })

  it('closes on Escape and on a click outside', async () => {
    await openSettings()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()

    await userEvent.click(button('Settings'))
    await userEvent.click(document.documentElement)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
