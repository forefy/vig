import { describe, expect, it } from 'vitest'
import { fileStem } from './view'

describe('fileStem', () => {
  it('keeps a repository readable', () => {
    expect(fileStem('org/repo')).toBe('org-repo')
  })
  it('drops the scheme of a trace target and what a file system refuses', () => {
    expect(fileStem('https://bullpen.fi')).toBe('bullpen.fi')
    expect(fileStem('a:b/c?d')).toBe('a-b-c-d')
  })
  it('never returns an empty name', () => {
    expect(fileStem('://')).toBe('report')
  })
})
