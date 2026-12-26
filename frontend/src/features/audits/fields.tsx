import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { StateBadge } from '@/components/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

// A list the customer writes: a fixed first entry when there is one, the
// entries added so far with a remove mark, and the input that adds one.
// Membership is the whole control; what an entry is reads from its badge.
// A pasted column or comma list adds every valid entry at once and leaves
// the ones it refused in the input.
export function ListField({
  label,
  fixed,
  fixedWord,
  itemWord,
  emptyWord,
  items,
  placeholder,
  valid,
  normalize,
  separator = /[\s,]+/,
  onChange,
}: {
  label: string
  fixed?: string
  fixedWord?: string
  itemWord: string
  emptyWord?: string
  items: string[]
  placeholder: string
  valid: (v: string) => boolean
  normalize: (v: string) => string
  separator?: RegExp
  onChange: (items: string[]) => void
}) {
  const [draft, setDraft] = useState('')
  const split = (text: string) => [...new Set(text.split(separator).map(normalize).filter(Boolean))]
  const addable = (v: string) => valid(v) && !items.includes(v)
  const values = split(draft)
  const ok = values.length > 0 && values.every(addable)
  function addAll(text: string) {
    const all = split(text)
    const good = all.filter(addable)
    if (good.length > 0) onChange([...items, ...good])
    setDraft(all.filter((v) => !valid(v)).join(' '))
  }
  function add() {
    if (ok) addAll(draft)
  }
  return (
    <Section label={label} count={items.length > 1 ? items.length : undefined}>
      <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto rounded-md border border-border bg-card p-1.5">
        {fixed && (
          <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded px-2 py-1.5 font-mono text-[12.5px]">
            <span className="truncate">{fixed}</span>
            <StateBadge state="ok">{fixedWord}</StateBadge>
          </li>
        )}
        {items.map((x) => (
          <li key={x} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded px-2 py-1 font-mono text-[12.5px] hover:bg-accent/40">
            <span className="truncate">{x}</span>
            <StateBadge state="neutral">{itemWord}</StateBadge>
            <Button size="icon-xs" variant="ghost" onClick={() => onChange(items.filter((y) => y !== x))} aria-label={`Remove ${x}`}>
              <X className="size-3.5" />
            </Button>
          </li>
        ))}
        {!fixed && items.length === 0 && emptyWord && (
          <li className="px-2 py-1.5">
            <StateBadge state="neutral">{emptyWord}</StateBadge>
          </li>
        )}
      </ul>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text')
            if (draft || split(text).length < 2) return
            e.preventDefault()
            addAll(text)
          }}
          placeholder={placeholder}
          spellCheck={false}
          aria-label={label}
          className={cn('h-10 font-mono', draft && !ok && 'border-bad')}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add()
          }}
        />
        <Button className="h-10" disabled={!ok} onClick={add}>
          <Plus className="size-4" /> Add
        </Button>
      </div>
    </Section>
  )
}

export function Section({ label, count, children }: { label: string; count?: number; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="label-caps">
        {label}
        {count !== undefined && <span className="num ml-2 text-faint">{count}</span>}
      </span>
      {children}
    </div>
  )
}
