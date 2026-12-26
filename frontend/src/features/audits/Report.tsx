import { cloudPlaces } from '@/adapters/cloud/scope'
import { Link, useParams } from 'react-router'
import { Helmet } from 'react-helmet-async'
import { useQueryClient } from '@tanstack/react-query'
import { Globe, GitCommitHorizontal } from 'lucide-react'
import { $api } from '@/api/hooks'
import { api } from '@/api/client'
import { Page, PageHeader } from '@/app/Shell'
import { Loading } from '@/features/auth/guards'
import { Pin, StateBadge, MethodsStrip } from '@/components/primitives'
import { Button } from '@/components/ui/button'
import { ExportDialog } from './export'
import { Revisions } from './revisions'
import { useReportView } from './view'
import { Switch } from '@/components/ui/switch'
import { ProblemBadge } from '@/components/ui/states'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

import { ReportBody } from './ReportBody'

// Document archetype: pinning header, findings stream, side index.
export function ReportPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const q = $api.useQuery('get', '/v1/audits/{id}/report', { params: { path: { id } } })
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['get', '/v1/audits/{id}/report'] })
    void qc.invalidateQueries({ queryKey: ['get', '/v1/reports/{slug}'] })
  }
  const publish = $api.useMutation('post', '/v1/audits/{id}/report/publish', { onSuccess: invalidate, onError: () => toast.error('Could not publish') })
  const unpublish = $api.useMutation('delete', '/v1/audits/{id}/report/publish', { onSuccess: invalidate, onError: () => toast.error('Could not unpublish') })
  const view = useReportView(q.data)
  if (q.isLoading) return <Loading />
  if (q.isError) return <Page><ProblemBadge error={q.error} onRetry={() => void q.refetch()} /></Page>
  const r = q.data
  if (!r) return <Page><StateBadge state="pending">no report yet</StateBadge></Page>
  const doc = r.document
  const pin = doc.report.pin
  const isPublic = !!r.published_slug
  const reaudit = `/app/audits/new?${new URLSearchParams({
    from: id,
    repo: pin.repo,
    base: pin.commit,
    programs: (pin.programs ?? []).map((p) => p.id).join(','),
    coverage: 'diff',
  }).toString()}`
  return (
    <Page wide>
      <Helmet>
        <title>Report {pin.repo}</title>
      </Helmet>
      <PageHeader
        eyebrow="report"
        title={<span className="font-mono">{pin.repo}<Revisions report={r} className="ml-3 align-middle" /></span>}
        aside={
          <>
            {/* A trace has no next commit to audit: an incident is read again, not rebuilt. */}
            {r.adapter !== 'trace' && (
              <Button variant="outline" size="sm" render={<Link to={reaudit} />}>
                <GitCommitHorizontal className="size-4" /> Audit new commit
              </Button>
            )}
            <ExportDialog target={{ id }} repo={pin.repo} components={(pin.programs ?? []).length + (pin.repos ?? []).length + cloudPlaces(pin.cloud)} {...view} />
            {r.is_owner && (
              <label className="flex h-7 items-center gap-2 rounded-md border border-border px-2.5 text-xs">
                <Globe className={cn('size-3.5', isPublic ? 'text-ok' : 'text-muted-foreground')} />
                {isPublic ? (
                  <a href={`/r/${r.published_slug}`} target="_blank" rel="noreferrer" className="font-mono hover:underline">/r/{r.published_slug}</a>
                ) : (
                  <span className="text-muted-foreground">private</span>
                )}
                <Switch
                  checked={isPublic}
                  disabled={publish.isPending || unpublish.isPending}
                  onCheckedChange={(v) => (v ? publish.mutate({ params: { path: { id } } }) : unpublish.mutate({ params: { path: { id } } }))}
                />
              </label>
            )}
          </>
        }
      >
        <div className="mt-2 flex flex-col gap-2">
          <Pin pin={pin} adapter={r.adapter} findings={doc.findings ?? []} />
          <MethodsStrip methods={doc.report.methods} />
        </div>
      </PageHeader>
      <ReportBody
        report={r}
        surfaceHref={`/app/audits/${id}/surface`}
        onStatus={async (f, status, reason) => {
          if (!f.id) return
          const res = await api.PATCH('/v1/audits/{id}/report/findings/{fid}', { params: { path: { id, fid: f.id } }, body: { status, reason } })
          if (res.error) {
            toast.error('Could not update')
            throw new Error('status failed')
          }
          invalidate()
        }}
        onSeverity={async (f, severity, reason) => {
          if (!f.id) return
          const res = await api.PATCH('/v1/audits/{id}/report/findings/{fid}/severity', { params: { path: { id, fid: f.id } }, body: { severity, reason } })
          if (res.error) {
            toast.error('Could not re-rate')
            throw new Error('re-rate failed')
          }
          invalidate()
        }}
      />
    </Page>
  )
}
