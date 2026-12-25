import { describe, expect, it } from 'vitest'
import { prepareMedia } from './mediaFile'

const file = (name: string, size = 100, type = '') =>
  new File([new Uint8Array(size)], name, { type })

const smaller = async () => new Blob([new Uint8Array(10)])

describe('a file a person adds', () => {
  it('becomes WebP when it is a PNG or JPEG that gets smaller', async () => {
    const prepared = await prepareMedia(file('Login Error (2).PNG'), smaller)

    expect(prepared.name).toMatch(/^[0-9a-f]{8}-login-error-2\.webp$/)
    expect(prepared.blob.size).toBe(10)
  })

  it.each(['a.gif', 'a.svg', 'a.webp', 'a.mp4'])('is kept as it is: %s', async (name) => {
    const prepared = await prepareMedia(file(name), smaller)

    expect(prepared.name.slice(9)).toBe(name)
    expect(prepared.blob.size).toBe(100)
  })

  it('is kept when WebP is larger or cannot be written', async () => {
    const larger = async () => new Blob([new Uint8Array(200)])
    const failing = async () => Promise.reject(new Error('no canvas'))

    expect((await prepareMedia(file('a.png'), larger)).name).toMatch(/-a\.png$/)
    expect((await prepareMedia(file('a.jpg'), failing)).name).toMatch(/-a\.jpg$/)
  })

  it('gets the same name when it is added twice, and another for other content', async () => {
    const first = await prepareMedia(file('a.gif'))

    expect((await prepareMedia(file('a.gif'))).name).toBe(first.name)
    expect((await prepareMedia(file('a.gif', 101))).name).not.toBe(first.name)
  })

  it('takes its type from the clipboard when it has no name', async () => {
    expect((await prepareMedia(file('pasted', 100, 'image/gif'))).name).toMatch(/-pasted\.gif$/)
  })

  it('is refused when it has another type or is over 50 MB', async () => {
    await expect(prepareMedia(file('a.pdf'))).rejects.toThrow('can be added')
    await expect(prepareMedia(file('a.mp4', 50 * 1024 * 1024 + 1))).rejects.toThrow('50 MB')
  })
})
