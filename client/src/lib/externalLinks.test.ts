import { describe, expect, it } from 'vitest'
import { externalUrl } from './externalLinks'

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
    expect(externalUrl('wails://wails.localhost/github/o/r/docs/a.md', desktopOrigin)).toBeNull()
  })
  it('leaves other schemes and unparsable addresses alone', () => {
    expect(externalUrl('mailto:a@example.com', desktopOrigin)).toBeNull()
    expect(externalUrl('', desktopOrigin)).toBeNull()
  })
})
