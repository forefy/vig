import type { components } from '@/api/client'

export type CloudScope = components['schemas']['CloudScope']
type StepSpec = components['schemas']['StepSpec']

// The cloud step as it is typed: one flat record, both providers.
export type CloudDraft = { awsRole: string; awsAccounts: string[]; gcpOrganization: string; gcpRoles: string[]; gcpProjects: string[] }

export const emptyCloud: CloudDraft = { awsRole: '', awsAccounts: [], gcpOrganization: '', gcpRoles: [], gcpProjects: [] }

const never = /^$/

// The adapter's own pattern for each field; a field it does not declare
// takes nothing.
export function patternsOf(step: StepSpec | undefined) {
  const re = (key: string) => {
    const p = step?.fields?.find((f) => f.key === key)?.pattern
    return p ? new RegExp(p) : never
  }
  return { awsRole: re('aws_role'), awsAccounts: re('aws_accounts'), gcpOrganization: re('gcp_organization'), gcpRoles: re('gcp_roles'), gcpProjects: re('gcp_projects') }
}

const usesAws = (d: CloudDraft) => d.awsRole.trim() !== '' || d.awsAccounts.length > 0
const usesGcp = (d: CloudDraft) => d.gcpOrganization.trim() !== '' || d.gcpRoles.length > 0 || d.gcpProjects.length > 0

// Each provider written about is whole, and there is at least one.
export function cloudValid(d: CloudDraft, step: StepSpec | undefined): boolean {
  const re = patternsOf(step)
  const org = d.gcpOrganization.trim()
  const aws = re.awsRole.test(d.awsRole.trim()) && d.awsAccounts.length > 0
  const gcp = d.gcpRoles.length > 0 && (org ? re.gcpOrganization.test(org) : d.gcpProjects.length > 0)
  return (usesAws(d) || usesGcp(d)) && (!usesAws(d) || aws) && (!usesGcp(d) || gcp)
}

export function cloudBody(d: CloudDraft): CloudScope {
  return {
    aws: usesAws(d) ? { role: d.awsRole.trim(), accounts: d.awsAccounts } : undefined,
    gcp: usesGcp(d) ? { organization: d.gcpOrganization.trim() || undefined, roles: d.gcpRoles, projects: d.gcpProjects.length ? d.gcpProjects : undefined } : undefined,
  }
}

// How many accounts and projects a scope names, for the export's choice.
export function cloudPlaces(s: CloudScope | null | undefined): number {
  return (s?.aws?.accounts ?? []).length + (s?.gcp?.projects ?? []).length
}
