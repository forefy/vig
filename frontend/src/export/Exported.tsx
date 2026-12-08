import { useEffect } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Pin, MethodsStrip } from '@/components/primitives'
import { ReportBody } from '@/features/audits/ReportBody'
import { fmtDate } from '@/lib/utils'
import type { Embedded } from './embedded'

// The open finding and step, and the query, live in the address like on
// the page, so a reload or a copied address lands on the same place.
function Address() {
  const { search } = useLocation()
  useEffect(() => {
    try {
      history.replaceState(null, '', `${location.pathname}${search}${location.hash}`)
    } catch { /* some browsers refuse this on a local file */ }
  }, [search])
  return null
}

// The report as one file: the page's own read view, fed from the document
// and the attachments the server wrote into this file. Nothing is fetched,
// so it opens from disk; nothing can be changed, since there is no server.
export function Exported({ report: r, visualSrc }: { report: Embedded['report']; visualSrc: (id: string) => string }) {
  const pin = r.document.report.pin
  return (
    <TooltipProvider>
      <MemoryRouter initialEntries={[`/${location.search}`]}>
        <Address />
        <div className="mx-auto max-w-[1200px] px-6 pb-20 md:px-10">
          <header className="flex flex-col gap-3 border-b border-border py-8">
            <span className="label-caps">report · {fmtDate(r.published_at ?? r.created_at)}</span>
            <h1 className="font-mono text-2xl">{pin.repo}</h1>
            <Pin pin={pin} adapter={r.adapter} findings={r.document.findings ?? []} />
            <MethodsStrip methods={r.document.report.methods} />
          </header>
          <div className="pt-8">
            <ReportBody report={r} visualSrc={visualSrc} />
          </div>
        </div>
      </MemoryRouter>
    </TooltipProvider>
  )
}
