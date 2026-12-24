import { describe, expect, it } from 'vitest'
import { boardOfAddress, loginPath, switchAddress } from './boardPath'

describe('boardOfAddress', () => {
  it('takes the host and its repository segments', () => {
    expect(boardOfAddress('/github/o/r/board')).toBe('/github/o/r')
    expect(boardOfAddress('/azure/org/proj/repo/archive')).toBe('/azure/org/proj/repo')
    expect(boardOfAddress('/local/folder/docs/a.md')).toBe('/local/folder')
  })
  it('is empty outside a Board', () => {
    expect(boardOfAddress('/')).toBe('')
    expect(boardOfAddress('/guide/setup')).toBe('')
    expect(boardOfAddress('/github/o')).toBe('')
  })
})

describe('loginPath', () => {
  it('comes back to the page the person was on', () => {
    expect(loginPath('/github/o/fuda-x/archive?q=a b')).toBe(
      '/auth/github/login?return=%2Fgithub%2Fo%2Ffuda-x%2Farchive%3Fq%3Da%20b',
    )
  })
  it('logs in to Azure DevOps from an Azure Board', () => {
    expect(loginPath('/azure/o/p/fuda-x/board')).toBe(
      '/auth/azure/login?return=%2Fazure%2Fo%2Fp%2Ffuda-x%2Fboard',
    )
  })
  it('follows the login address the server names', () => {
    expect(loginPath('/', '/auth/azure/login')).toBe('/auth/azure/login?return=%2F')
  })
})

describe('switchAddress', () => {
  const to = '/github/o/b'

  it('stays on the tab and drops what belongs to one Board', () => {
    expect(switchAddress('/github/o/a/?owner=m&q=x&task=A-1', to)).toBe('/github/o/b/')
    expect(switchAddress('/github/o/a/?view=list&sort=added&label=bug', to)).toBe(
      '/github/o/b/?view=list&sort=added',
    )
    expect(switchAddress('/github/o/a/insights?range=4w', to)).toBe('/github/o/b/insights?range=4w')
    expect(switchAddress('/github/o/a/insights?from=2026-01-01&to=2026-02-01', to)).toBe(
      '/github/o/b/insights?from=2026-01-01&to=2026-02-01',
    )
    expect(switchAddress('/github/o/a/archive', to)).toBe('/github/o/b/archive')
  })

  it('goes from a Doc to the Docs start page, and keeps a Guide page', () => {
    expect(switchAddress('/github/o/a/docs/adr/1.md', to)).toBe('/github/o/b/docs')
    expect(switchAddress('/github/o/a/guide/setup', to)).toBe('/github/o/b/guide/setup')
  })

  it('opens the Board tab from the Board list', () => {
    expect(switchAddress('/', to)).toBe('/github/o/b/')
  })

  it('takes an Azure project with a space', () => {
    expect(switchAddress('/azure/o/My%20Project/a/archive', '/azure/o/My%20Project/b')).toBe(
      '/azure/o/My%20Project/b/archive',
    )
  })
})
