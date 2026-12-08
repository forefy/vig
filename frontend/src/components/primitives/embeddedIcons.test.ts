import { describe, expect, it } from 'vitest'
import { embeddedIcon, setEmbeddedIcons } from './embeddedIcons'

describe('embeddedIcon', () => {
  it('leaves the live page to ask the index, and an exported file to its own icons', () => {
    expect(embeddedIcon('arkm.com')).toBeNull()
    setEmbeddedIcons({ 'arkm.com': 'data:image/x-icon;base64,AA==' })
    expect(embeddedIcon('arkm.com')).toBe('data:image/x-icon;base64,AA==')
    expect(embeddedIcon('etherscan.io')).toBe('')
  })
})
