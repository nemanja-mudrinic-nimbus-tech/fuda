// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { externalUrl, systemBrowserLinks } from './externalLinks'

const desktopOrigin = 'null'
const webOrigin = 'https://fuda.example'

describe('externalUrl', () => {
  it('sends http and https addresses out of the desktop app', () => {
    expect(externalUrl('https://github.com/o/r/pull/1', desktopOrigin)).toBe(
      'https://github.com/o/r/pull/1',
    )
    expect(externalUrl('http://example.com/a?b=1', desktopOrigin)).toBe('http://example.com/a?b=1')
  })
  it('keeps links to the app itself inside it', () => {
    expect(externalUrl('https://fuda.example/?task=FU-1', webOrigin)).toBeNull()
    expect(externalUrl('http://wails.localhost/?task=FU-1', 'http://wails.localhost')).toBeNull()
    expect(externalUrl('wails://wails.localhost/github/o/r/docs/a.md', desktopOrigin)).toBeNull()
  })
  it('leaves other schemes and unparsable addresses alone', () => {
    expect(externalUrl('mailto:a@example.com', desktopOrigin)).toBeNull()
    expect(externalUrl('javascript:alert(1)', desktopOrigin)).toBeNull()
    expect(externalUrl('file:///etc/passwd', desktopOrigin)).toBeNull()
    expect(externalUrl('', desktopOrigin)).toBeNull()
  })
})

describe('systemBrowserLinks', () => {
  const open = vi.fn((_url: string) => Promise.resolve())
  const handle = systemBrowserLinks(open)

  window.addEventListener('click', handle, true)
  window.addEventListener('auxclick', handle, true)

  afterEach(() => {
    open.mockClear()
    document.body.innerHTML = ''
  })

  function click(html: string, init: MouseEventInit = {}, type = 'click') {
    document.body.innerHTML = html
    const target = document.querySelector('[data-target]') ?? document.body.firstElementChild!
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)

    return event
  }

  it('opens an external link in the system browser instead of the app window', () => {
    const event = click('<a href="https://github.com/o/r/pull/1"><span data-target>#1</span></a>')

    expect(open).toHaveBeenCalledWith('https://github.com/o/r/pull/1')
    expect(event.defaultPrevented).toBe(true)
  })
  it('still sees links whose own handler stops the click', () => {
    document.body.innerHTML = '<a href="https://github.com/o/r/pull/1">#1</a>'
    const link = document.querySelector('a')!
    link.addEventListener('click', (e) => e.stopPropagation())
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(open).toHaveBeenCalledOnce()
  })
  it('opens middle-clicked links too', () => {
    click('<a href="https://example.com">x</a>', { button: 1 }, 'auxclick')

    expect(open).toHaveBeenCalledWith('https://example.com/')
  })
  it('leaves internal links and right clicks to the app', () => {
    const internal = click('<a href="/?task=FU-1">FU-1</a>')
    click('<a href="https://example.com">x</a>', { button: 2 }, 'auxclick')

    expect(open).not.toHaveBeenCalled()
    expect(internal.defaultPrevented).toBe(false)
  })
})
