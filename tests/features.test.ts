import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { doubt, isArabic, westernDigits } from '../src/application/translate.ts'
import { makeService } from './helpers.ts'

const ARABIC_FONT = readFileSync(fileURLToPath(new URL('./fixtures/NotoNaskhArabic-Regular.ttf', import.meta.url))).toString('base64')

const LETTER = ['بنك الميناء', 'شهادة بنكية', 'التاريخ: ١٢ يناير ٢٠٢٧', 'نشهد نحن بنك الميناء بأن السيدة مارا إليز ليندن عميلة لدينا', 'رصيد الحساب: ٨٥٬٤٠٠ جنيه مصري', 'رقم الشهادة: ٤٤١٧']
const ENGLISH = ['Harbour Bank', 'Bank certificate', 'Date: 12 January 2027', 'We, Harbour Bank, certify that Ms Mara Elise Linden is our customer', 'Account balance: 85,400 Egyptian pounds', 'Certificate number: 4417']
describe('what a translation may not change', () => {
  it('knows Arabic when it sees it', () => { expect(isArabic(LETTER.join('\n'))).toBe(true); expect(isArabic('Harbour Bank. Balance 85,400')).toBe(false); expect(westernDigits('٨٥٬٤٠٠ ۱۲')).toBe('85,400 12') })
  it('passes a faithful line', () => LETTER.forEach((l, i) => expect([l, doubt(l, ENGLISH[i])]).toEqual([l, undefined])))
  it('catches a changed number, date, month or missing line', () => {
    expect(doubt(LETTER[4], 'Account balance: 58,400 Egyptian pounds')).toMatch(/85400/); expect(doubt(LETTER[2], 'Date: 12 June 2027')).toMatch(/month/); expect(doubt(LETTER[5], 'Certificate number')).toMatch(/4417/)
    expect(doubt(LETTER[0], '')).toMatch(/not translated/); expect(doubt(LETTER[0], 'بنك Harbour')).toMatch(/still in Arabic/); expect(doubt(LETTER[0], 'Harbour Bank, founded 1950')).toMatch(/adds 1950/)
  })
})

/** Scripted answers, not a model: this tests what we do with an answer, not how good one is. */
let srv: Server, url = '', reply: (u: any) => unknown = () => ({})
let pdf: Buffer, png: Buffer
beforeAll(async () => {
  srv = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply(JSON.parse(JSON.parse(b).messages[1].content))) } }] })) }) }); await new Promise<void>((r) => srv.listen(0, r)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`
  const b = await chromium.launch({ executablePath: process.env.CLEMENTINE_CHROMIUM }), p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
  await p.setContent(`<style>@font-face{font-family:DocArabic;src:url(data:font/ttf;base64,${ARABIC_FONT})}body{margin:0}</style><body dir=rtl lang=ar style="font:32px/1.9 DocArabic,sans-serif;padding:60px;background:#fff">${LETTER.map((l) => `<p style="margin:0;white-space:nowrap">${l}</p>`).join('')}</body>`)
  await p.evaluate(() => document.fonts.ready)
  pdf = Buffer.from(await p.pdf({ width: '14in', height: '9in', printBackground: true })); png = Buffer.from(await p.screenshot()); await b.close()
}, 30_000)
afterAll(() => srv.close())
const ready = () => { const s = makeService(); s.setSettings({ model: { preset: 'custom', baseUrl: url, model: 'scripted' }, crossCheck: false }); const c = s.create('schengen'); s.setFacts(c.id, { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04' }); return { s, id: c.id } }

describe('Arabic documents', () => {
  it('a PDF is read in the right order, translated and printed', async () => {
    const { s, id } = ready(); reply = (u) => (u.lines ? { lines: u.lines.map((l: any) => ({ n: l.n, english: ENGLISH[l.n] ?? '' })) } : { facts: [] })
    const { doc } = await s.addDocument(id, 'bank.pdf', 'application/pdf', pdf, 'bank'); expect(doc.arabic).toBe(true)
    const v = await s.translateDocument(id, doc.id), lines = s.translation(id, doc.id); expect(lines.map((l) => l.from.replace(/\s+/g, ' '))).toEqual(LETTER); expect(lines.map((l) => l.doubt)).toEqual(LETTER.map(() => undefined))
    expect(v.docs[0].translated!.doubts).toBe(0); expect((await s.translationPdf(id, doc.id)).subarray(0, 4).toString()).toBe('%PDF'); expect(s.get(id).sheet.facts['identity.surname'].source.kind).toBe('user')
  }, 60_000)
  it('a picture is read with the Arabic reader', async () => {
    const { s, id } = ready(); const { doc } = await s.addDocument(id, 'bank.png', 'image/png', png, 'bank'); expect(doc.arabic).toBe(true)
    let seen: string[] = []; reply = (u) => { seen = u.lines.map((l: any) => l.text); return { lines: [] } }; await s.translateDocument(id, doc.id); const words = LETTER.join(' ').split(' ').filter((w) => /[\u0621-\u064A]{3}/.test(w)), got = seen.join(' '); expect(words.filter((w) => got.includes(w)).length / words.length).toBeGreaterThan(0.8)
    expect(s.translation(id, doc.id).every((l) => l.doubt || !isArabic(l.from))).toBe(true); const v = s.fixTranslation(id, doc.id, 0, 'Harbour Bank'); expect(v.docs[0].translated!.doubts).toBe(s.translation(id, doc.id).filter((l) => l.doubt).length)
  }, 60_000)
})
describe('second opinion', () => {
  it('keeps only what it can quote, and goes stale when the file changes', async () => {
    const { s, id } = ready(); reply = () => ({ facts: [] }); await s.addDocument(id, 'letter.txt', 'text/plain', Buffer.from('Harbour School confirms that Mara Linden has approved leave from 23 February 2027 to 1 March 2027.'), 'employment')
    reply = (u) => (u.details ? { problems: [{ title: 'Leave ends before the trip does', detail: 'Your leave ends on 1 March and you fly home on 4 March.', quotes: [{ where: 'letter.txt', text: 'approved leave from 23 February 2027 to 1 March 2027' }] }, { title: 'Invented', detail: 'Not in the file.', quotes: [{ where: 'letter.txt', text: 'has a criminal record' }] }, { title: 'No quote', detail: 'x', quotes: [] }] } : { facts: [] })
    const v = await s.opinion(id); expect(v.opinion!.items.map((x) => x.title)).toEqual(['Leave ends before the trip does']); expect(v.opinion!.dropped).toBe(2); expect(v.opinion).toMatchObject({ stale: false })
    expect(s.setFacts(id, { 'trip.departure': '2027-03-01' }).case.opinion).toMatchObject({ stale: true })
  })
  it('says what is missing when there is no model', async () => { const s = makeService(), c = s.create('schengen'); await expect(s.opinion(c.id)).rejects.toThrow(/needs a model/) })
})
