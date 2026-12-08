import type { components } from '@/api/client'

type Report = components['schemas']['Report']

// What the server writes into an exported file: the report as the page
// gets it, each attachment's bytes in base64 under its id, and each tool
// site's icon under its host name.
export type Embedded = { report: Report; visuals: Record<string, { mime: string; data: string }>; icons: Record<string, string> }

export function readEmbedded(doc: Document): Embedded | null {
  const el = doc.getElementById('vig-report')
  if (!el?.textContent) return null
  try {
    const v = JSON.parse(el.textContent) as Partial<Embedded>
    if (!v.report?.document) return null
    return { report: v.report, visuals: v.visuals ?? {}, icons: v.icons ?? {} }
  } catch {
    return null
  }
}

// blobUrls turns the embedded bytes into addresses the page can show, open
// in a tab, seek in and save: a browser refuses to open a data: address in
// a tab, and a blob: one it takes. Each is made on first use.
export function blobUrls(visuals: Embedded['visuals']): (id: string) => string {
  const made = new Map<string, string>()
  return (id) => {
    const have = made.get(id)
    if (have !== undefined) return have
    const v = visuals[id]
    let url = ''
    if (v) {
      const bin = atob(v.data)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      url = URL.createObjectURL(new Blob([bytes], { type: v.mime }))
    }
    made.set(id, url)
    return url
  }
}
