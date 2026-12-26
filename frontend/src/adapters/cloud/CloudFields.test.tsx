import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Pin } from '@/components/primitives'
import { CloudFields } from './CloudFields'
import { cloudBody, cloudValid, emptyCloud, type CloudDraft } from './scope'
import spec from '../../../../backend/openapi.json'
import type { components } from '@/api/client'

afterEach(cleanup)

// The step as the adapter declares it. Every id below is invented.
const step = {
  key: 'cloud', title: 'Scope',
  fields: [
    { key: 'aws_role', kind: 'text', label: 'Role', required: false, pattern: '^[A-Za-z0-9_+=,.@-]{1,64}$' },
    { key: 'aws_accounts', kind: 'list', label: 'Accounts', required: false, pattern: '^[0-9]{12}$' },
    { key: 'gcp_organization', kind: 'text', label: 'Organization', required: false, pattern: '^[0-9]{6,20}$' },
    { key: 'gcp_roles', kind: 'list', label: 'Roles', required: false, pattern: '^[A-Za-z][A-Za-z0-9 ._/-]{1,99}$' },
    { key: 'gcp_projects', kind: 'list', label: 'Projects', required: false, pattern: '^([a-z0-9.-]+:)?[a-z][a-z0-9-]{4,28}[a-z0-9]$' },
  ],
} as components['schemas']['StepSpec']

let last: CloudDraft = emptyCloud
function Step() {
  const [v, setV] = useState(emptyCloud)
  return <CloudFields step={step} value={v} onChange={(d) => { last = d; setV(d) }} />
}
const paste = (name: string, text: string) => fireEvent.paste(screen.getByRole('textbox', { name }), { clipboardData: { getData: () => text } })

describe('the cloud step', () => {
  it('takes a pasted column of accounts, zeros kept, and leaves what it refused', () => {
    render(<Step />)
    paste('accounts', '  000000000012\n  111122223333\n  000000000012\n  42\n')
    expect(last.awsAccounts).toEqual(['000000000012', '111122223333'])
    expect((screen.getByRole('textbox', { name: 'accounts' }) as HTMLInputElement).value).toBe('42')
  })

  it('keeps a role of two words whole', () => {
    render(<Step />)
    paste('roles', 'Viewer, Security Reviewer')
    expect(last.gcpRoles).toEqual(['Viewer', 'Security Reviewer'])
  })

  it('is complete with one whole provider, not with half of one', () => {
    const aws = { ...emptyCloud, awsRole: 'external-audit', awsAccounts: ['000000000012'] }
    expect(cloudValid(emptyCloud, step)).toBe(false)
    expect(cloudValid(aws, step)).toBe(true)
    expect(cloudValid({ ...aws, awsRole: '' }, step)).toBe(false)
    expect(cloudValid({ ...aws, gcpOrganization: '123456789012' }, step)).toBe(false)
    expect(cloudValid({ ...emptyCloud, gcpOrganization: '123456789012', gcpRoles: ['Viewer'] }, step)).toBe(true)
    expect(cloudValid({ ...emptyCloud, gcpProjects: ['demo-billing'], gcpRoles: ['Viewer'] }, step)).toBe(true)
    expect(cloudBody(aws)).toEqual({ aws: { role: 'external-audit', accounts: ['000000000012'] }, gcp: undefined })
  })

  it('is a scope the API names', () => {
    expect(Object.keys(spec.components.schemas.CloudScope.properties)).toEqual(expect.arrayContaining(['aws', 'gcp']))
  })
})

describe('a cloud pin', () => {
  const projects = Array.from({ length: 126 }, (_, i) => `demo-project-${String(i + 1).padStart(3, '0')}`)
  const pin = {
    repo: 'aws/000000000012 gcp/123456789012', commit: '0197a100-0000-7000-8000-000000000001', programs: [],
    cloud: { aws: { role: 'external-audit', accounts: ['000000000012', '111122223333'] }, gcp: { organization: '123456789012', roles: ['Viewer', 'Security Reviewer'], projects } },
  } as components['schemas']['Pin']

  it('shows every account, folds a long project list and names no commit', () => {
    render(<TooltipProvider><Pin pin={pin} adapter="cloud" /></TooltipProvider>)
    expect(screen.getByText('111122223333')).toBeTruthy()
    expect(screen.getByText('126 projects')).toBeTruthy()
    expect(screen.queryByText('demo-project-126')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '114 others' }))
    expect(screen.getByText('demo-project-126')).toBeTruthy()
    expect(screen.queryByText('commit')).toBeNull()
    expect(screen.queryByText('source only')).toBeNull()
  })
})
