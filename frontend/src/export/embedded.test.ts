import { describe, expect, it } from 'vitest'
import { readEmbedded } from './embedded'

const page = (json: string) => {
  const doc = document.implementation.createHTMLDocument('t')
  const el = doc.createElement('script')
  el.id = 'vig-report'
  el.type = 'application/json'
  el.textContent = json
  doc.body.appendChild(el)
  return doc
}

describe('readEmbedded', () => {
  it('reads the report and its attachments', () => {
    const got = readEmbedded(page(JSON.stringify({ report: { document: { findings: [] } }, visuals: { a: { mime: 'image/png', data: 'AA==' } } })))
    expect(got?.visuals.a?.mime).toBe('image/png')
  })
  it('reads the icons the file carries, and none from an older file', () => {
    const report = { document: { findings: [] } }
    expect(readEmbedded(page(JSON.stringify({ report, icons: { 'arkm.com': 'data:image/x-icon;base64,AA==' } })))?.icons['arkm.com']).toContain('data:image')
    expect(readEmbedded(page(JSON.stringify({ report })))?.icons).toEqual({})
  })
  it('gives nothing for a file without data or with broken data', () => {
    expect(readEmbedded(document.implementation.createHTMLDocument('t'))).toBeNull()
    expect(readEmbedded(page('{'))).toBeNull()
    expect(readEmbedded(page('{"visuals":{}}'))).toBeNull()
  })
})
