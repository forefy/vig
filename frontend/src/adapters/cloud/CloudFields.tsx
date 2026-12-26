import { Input } from '@/components/ui/input'
import { StateBadge } from '@/components/primitives'
import { ListField, Section } from '@/features/audits/fields'
import { cn } from '@/lib/utils'
import { patternsOf, type CloudDraft } from './scope'
import type { components } from '@/api/client'

type StepSpec = components['schemas']['StepSpec']

const trim = (v: string) => v.trim()

// The cloud step: what a read-only grant reaches at each provider. Either
// one alone is a scope. No field takes a credential.
export function CloudFields({ step, value, onChange }: { step: StepSpec | undefined; value: CloudDraft; onChange: (d: CloudDraft) => void }) {
  const re = patternsOf(step)
  const set = (part: Partial<CloudDraft>) => onChange({ ...value, ...part })
  const text = (key: 'awsRole' | 'gcpOrganization', label: string, placeholder: string) => (
    <Input
      value={value[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={label}
      className={cn('h-10 font-mono', value[key] && !re[key].test(value[key].trim()) && 'border-bad')}
    />
  )
  return (
    <>
      <Provider name="AWS">
        <Section label="role">{text('awsRole', 'AWS role', 'external-audit')}</Section>
        <ListField label="accounts" itemWord="account" emptyWord="none" items={value.awsAccounts} placeholder="123456789012" valid={(v) => re.awsAccounts.test(v)} normalize={trim} onChange={(awsAccounts) => set({ awsAccounts })} />
      </Provider>
      <Provider name="GCP">
        <Section label="organization">{text('gcpOrganization', 'GCP organization', '123456789012')}</Section>
        <ListField label="roles" itemWord="role" emptyWord="none" items={value.gcpRoles} placeholder="Viewer, Security Reviewer" valid={(v) => re.gcpRoles.test(v)} normalize={trim} separator={/[\n,]+/} onChange={(gcpRoles) => set({ gcpRoles })} />
        <ListField label="projects" itemWord="project" emptyWord={value.gcpOrganization.trim() ? 'every project' : 'none'} items={value.gcpProjects} placeholder="project-id" valid={(v) => re.gcpProjects.test(v)} normalize={trim} onChange={(gcpProjects) => set({ gcpProjects })} />
      </Provider>
    </>
  )
}

function Provider({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section aria-label={name} className="flex flex-col gap-5 rounded-md border border-border p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-sm">{name}</span>
        <StateBadge state="ok">read-only</StateBadge>
      </div>
      {children}
    </section>
  )
}
