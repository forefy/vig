import { describe, expect, it, vi, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VisualFigure } from './Visual'

const visual = { id: '00000000-0000-0000-0000-000000000001', caption: 'The wallet and its tag', mime: 'image/png' }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('VisualFigure image', () => {
  it('opens a larger preview on a press', async () => {
    render(<VisualFigure visual={visual} src="/v/1" />)
    expect(screen.getAllByRole('img')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /open larger/i }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('link', { name: /full size/i }).getAttribute('href')).toBe('/v/1')
  })

  it('copies the picture on a right click where the browser can', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', class { items: unknown; constructor(items: unknown) { this.items = items } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: async () => new Blob(['x'], { type: 'image/png' }) }))
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true })
    render(<VisualFigure visual={visual} src="/v/1" />)
    const menu = fireEvent.contextMenu(screen.getByRole('button', { name: /open larger/i }))
    expect(menu).toBe(false)
    expect(await screen.findByText('copied')).toBeTruthy()
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('leaves the browser menu alone where the page was refused the clipboard', async () => {
    const write = vi.fn()
    vi.stubGlobal('ClipboardItem', class { items: unknown; constructor(items: unknown) { this.items = items } })
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true })
    Object.defineProperty(navigator, 'permissions', { value: { query: vi.fn().mockResolvedValue({ state: 'denied' }) }, configurable: true })
    render(<VisualFigure visual={visual} src="/v/1" />)
    // The refusal arrives after the first render; a press before it copies.
    await act(async () => {})
    expect(fireEvent.contextMenu(screen.getByRole('button', { name: /open larger/i }))).toBe(true)
    expect(write).not.toHaveBeenCalled()
    Object.defineProperty(navigator, 'permissions', { value: undefined, configurable: true })
  })

  it('leaves the browser menu alone where it cannot', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    render(<VisualFigure visual={visual} src="/v/1" />)
    expect(fireEvent.contextMenu(screen.getByRole('button', { name: /open larger/i }))).toBe(true)
  })
})
