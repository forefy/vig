import { useState } from 'react'
import { Server, List, ScrollText, Wrench } from 'lucide-react'
import { FactGroup, FactRow } from './Facts'
import { StateBadge } from './StateBadge'
import { embeddedIcon } from './embeddedIcons'
import type { components } from '@/api/client'

type Methods = components['schemas']['Methods']
type Evidence = components['schemas']['Evidence']

// How a report was produced, in the same shape as scope: what looked, and
// what it ran. The campaign's numbers live on the tool rather than on the
// page - they are detail for whoever asks, not a headline.
// A long tool list opens on its first few, with the rest one click away.
const TOOLS_SHOWN = 4

export function MethodsStrip({ methods }: { methods: Methods | null | undefined }) {
  const [open, setOpen] = useState(false)
  if (!methods) return null
  const fz = methods.fuzzing
  const agents = [methods.static && 'static', methods.bytecode && 'bytecode', methods.onchain && 'on-chain', methods.live && 'live'].filter(Boolean) as string[]
  const tools = methods.tools ?? []
  if (agents.length === 0 && !fz && tools.length === 0) return null
  return (
    <FactGroup label="methods">
      {agents.length > 0 && (
        <FactRow kind="agents">
          <span className="flex flex-wrap items-center gap-1.5">
            {agents.map((a) => (
              <StateBadge key={a} state="neutral">{a}</StateBadge>
            ))}
          </span>
        </FactRow>
      )}
      {fz && (
        <FactRow kind="tools">
          <span className="flex flex-wrap items-center gap-1.5">
            <StateBadge state={fz.crashes > 0 ? 'warn' : 'neutral'} tip={campaign(fz)}>{fz.tool}</StateBadge>
          </span>
        </FactRow>
      )}
      {/* The named tools the work went through, one a line: its own icon,
          its name linking to it, and what it was used for. */}
      {tools.length > 0 && (
        <FactRow kind="tools">
          <ul className="flex w-full min-w-0 flex-col gap-1">
            {(open ? tools : tools.slice(0, TOOLS_SHOWN)).map((t) => (
              <li key={t.name} className="grid grid-cols-[1rem_minmax(0,14rem)_minmax(0,1fr)] items-center gap-x-2.5 text-[12.5px] leading-5 max-sm:grid-cols-[1rem_minmax(0,1fr)]">
                <ToolIcon url={t.url ?? undefined} name={t.name} />
                {t.url ? (
                  <a href={t.url} target="_blank" rel="noreferrer" className="truncate font-mono text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground">{t.name}</a>
                ) : (
                  <span className="truncate font-mono text-foreground">{t.name}</span>
                )}
                {t.did && <span title={t.did} className="truncate text-muted-foreground max-sm:col-start-2 max-sm:whitespace-normal">{t.did}</span>}
              </li>
            ))}
          </ul>
          {tools.length > TOOLS_SHOWN && (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1.5 self-start pl-[1.625rem] font-mono text-[11.5px] text-muted-foreground underline decoration-border underline-offset-2 hover:text-foreground">
              {open ? 'show less' : `show ${tools.length - TOOLS_SHOWN} more`}
            </button>
          )}
        </FactRow>
      )}
    </FactGroup>
  )
}

// A tool's icon, asked of a public icon index by host name alone, since many
// sites refuse to serve their own icon to another page. One that never
// loads leaves its place empty, so the names stay in a column.
function ToolIcon({ url, name = '', className = 'size-4 self-center' }: { url?: string; name?: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  let host = ''
  try {
    host = new URL(url ?? '').hostname
  } catch {
    // no address, no icon
  }
  // A tool with no site, or whose icon never loads, gets a plain mark for
  // the kind of thing it is, so no row stands without one.
  const src = embeddedIcon(host) ?? `https://icons.duckduckgo.com/ip3/${host}.ico`
  if (!host || failed || !src) {
    const Mark = /node|rpc|indexer/i.test(name) ? Server : /list|label/i.test(name) ? List : /log/i.test(name) ? ScrollText : Wrench
    return <Mark className={`${className} text-muted-foreground`} strokeWidth={1.75} aria-hidden="true" />
  }
  return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`${className} rounded-sm`} />
}

// The campaign, for the tool's tooltip.
function campaign(fz: NonNullable<Methods['fuzzing']>) {
  const hours = Math.round((fz.duration_s ?? 0) / 3600)
  return [
    `${fz.runs.toLocaleString('en-US')} runs`,
    fz.harnesses > 0 ? `${fz.harnesses} ${fz.harnesses === 1 ? 'harness' : 'harnesses'}` : '',
    `${fz.crashes} ${fz.crashes === 1 ? 'crash' : 'crashes'}`,
    hours > 0 ? `${hours}h` : '',
    fz.coverage ?? '',
  ]
    .filter(Boolean)
    .join(' \u00b7 ')
}

const explorers: Record<string, string> = {
  etherscan: 'https://etherscan.io',
  arbiscan: 'https://arbiscan.io',
  polygonscan: 'https://polygonscan.com',
  bscscan: 'https://bscscan.com',
  basescan: 'https://basescan.org',
  solscan: 'https://solscan.io',
  tronscan: 'https://tronscan.org',
  blockscout: 'https://www.blockscout.com',
}

const evidenceWord: Record<string, string> = { static: 'static', fuzz: 'fuzz', onchain: 'on-chain', bytecode: 'bytecode' }

// The kind of evidence behind a finding, with its artifact in mono.
export function EvidenceBadge({ evidence, tools }: { evidence: Evidence | null | undefined; tools?: Methods['tools'] }) {
  if (!evidence) return null
  // A finding that names its tools shows each with its own icon, matched by
  // name to the report's tool list for the address the icon comes from.
  const names = (evidence.tool ?? '').split(',').map((n) => n.trim()).filter(Boolean)
  const list = tools ?? []
  // A finding may name a tool more briefly than the report's list does, so a
  // name also matches a listed tool that starts with it, and then the well
  // known explorers by their own address.
  const address = (n: string) => {
    const k = n.toLowerCase()
    const hit = list.find((t) => t.name.toLowerCase() === k) ?? list.find((t) => t.name.toLowerCase().startsWith(k + ' '))
    return hit?.url ?? explorers[k]
  }
  const known = { get: address }
  if (names.length > 0 && names.some((n) => address(n))) {
    return (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {names.map((n) => {
          const url = known.get(n)
          return (
            <span key={n} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-foreground">
              <ToolIcon url={url} name={n} className="size-3.5" />
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2 hover:decoration-foreground">{n}</a>
              ) : (
                n
              )}
            </span>
          )
        })}
      </span>
    )
  }
  // The chip names what ran; what it produced is on hover. A finding carries
  // one line of these and the artifact is a reference, not a headline.
  const word = evidence.tool || evidenceWord[evidence.kind] || evidence.kind
  const detail = [evidence.tool ? evidenceWord[evidence.kind] ?? evidence.kind : '', evidence.artifact ?? ''].filter(Boolean).join(' \u00b7 ')
  return (
    <StateBadge
      state={evidence.kind === 'fuzz' || evidence.kind === 'onchain' ? 'pending' : 'neutral'}
      className="h-5 px-1.5 text-[10.5px]"
      tip={detail || undefined}
    >
      {word}
    </StateBadge>
  )
}
