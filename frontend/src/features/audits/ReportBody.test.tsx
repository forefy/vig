import { describe, expect, it, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ReportBody } from './ReportBody'
import type { components } from '@/api/client'

type Report = components['schemas']['Report']

const report = {
  id: 'r', audit_id: 'a', is_owner: false, created_at: '2026-12-08T00:00:00Z', revision: 1,
  document: {
    report: {
      pin: { repo: 'org/repo', commit: 'abc' },
      summary: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      asked: [{ item: 'Earlier incidents', met: false, closed_leads: [1] }],
      closed_leads: [{ title: 'A lead that went nowhere', state: 'dead_end', followed: 'What was followed.', stopped: 'Where it stopped.' }],
    },
    findings: [],
  },
} as unknown as Report

const show = () => render(<TooltipProvider><MemoryRouter><ReportBody report={report} /></MemoryRouter></TooltipProvider>)

afterEach(() => {
  cleanup()
  history.replaceState(null, '', location.pathname)
})

describe('closed leads', () => {
  it('are folded until asked for', () => {
    show()
    expect(screen.getByRole('button', { name: /closed leads/i }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('A lead that went nowhere')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /closed leads/i }))
    expect(screen.getByText('A lead that went nowhere')).toBeTruthy()
  })

  it('open when a scope item points at one', () => {
    show()
    act(() => {
      history.replaceState(null, '', '#closed-1')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByText('A lead that went nowhere')).toBeTruthy()
  })

  it('open on load when the address names one', () => {
    history.replaceState(null, '', '#closed-1')
    show()
    expect(screen.getByText('A lead that went nowhere')).toBeTruthy()
  })
})
