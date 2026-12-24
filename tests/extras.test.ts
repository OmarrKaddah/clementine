import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FACTS, fuzzPortal } from '../bench/fuzz-portal.ts'
import type { Gate } from '../src/domain/case.ts'
import { addFact, emptySheet } from '../src/domain/facts.ts'
import { fillPdfForm } from '../src/infrastructure/pdfform.ts'
import { finished, makeService, tmp } from './helpers.ts'

const at = '2026-01-01', sheet = (o: Record<string, string>) => Object.entries(o).reduce((s, [key, value]) => addFact(s, { key, value, source: { kind: 'user' }, status: 'verified', at }), emptySheet())
const until = async (f: () => unknown, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('waited too long for ' + f); await new Promise((r) => setTimeout(r, 25)) } }

describe('PDF forms', () => {
  it('fills what the file proves and leaves the rest, the declaration and the signature', async () => {
    const d = await PDFDocument.create(), p = d.addPage([595, 842]), font = await d.embedFont(StandardFonts.Helvetica), form = d.getForm(), t = (s: string, x: number, y: number) => p.drawText(s, { x, y, size: 10, font })
    const text = (name: string, x: number, y: number) => { const f = form.createTextField(name); f.addToPage(p, { x, y, width: 180, height: 18 }) }
    t('1. Surname (Family name)', 40, 800); text('a1', 40, 778); t('2. Date of birth (day-month-year)', 300, 800); text('a2', 300, 778)
    t('Current nationality:', 40, 740); text('a3', 160, 736); t('Sex:', 40, 700); for (const [i, l] of ['Male', 'Female', 'Other'].entries()) { form.createCheckBox('s' + i).addToPage(p, { x: 90 + i * 80, y: 697, width: 11, height: 11 }); t(l, 105 + i * 80, 699) }
    t("Father's surname", 40, 660); text('a4', 160, 656); form.createCheckBox('decl').addToPage(p, { x: 40, y: 620, width: 11, height: 11 }); t('I declare that the information above is true and complete.', 56, 622); t('Signature of applicant', 40, 580); text('a5', 160, 576)
    const r = await fillPdfForm(await d.save(), sheet({ 'identity.surname': 'Lindén', 'identity.dateOfBirth': '1994-08-12', 'identity.nationality': 'SWE', 'identity.sex': 'female' })), out = (await PDFDocument.load(r.pdf)).getForm()
    expect(out.getTextField('a1').getText()).toBe('Lindén'); expect(out.getTextField('a2').getText()).toMatch(/12.08.1994/); expect(out.getTextField('a3').getText()).toMatch(/Swed/)
    expect([0, 1, 2].map((i) => out.getCheckBox('s' + i).isChecked())).toEqual([false, true, false])
    expect(out.getCheckBox('decl').isChecked()).toBe(false); expect(out.getTextField('a4').getText() ?? '').toBe(''); expect(out.getTextField('a5').getText() ?? '').toBe('')
    expect(r.left.join('|')).toMatch(/Father/); expect(r.left.join('|')).toMatch(/Signature/)
  })
  it('says so when a PDF has nothing to fill', async () => { const d = await PDFDocument.create(); d.addPage(); await expect(fillPdfForm(await d.save(), emptySheet())).rejects.toThrow(/no fillable fields/) })
})

describe('people travelling together', () => {
  it('carries over the trip and never the person', () => {
    const s = makeService(), c = s.create('schengen', 'Amara', 'https://example.org'); s.setFacts(c.id, FACTS)
    const v = s.companion(c.id, 'Chidi'), k = Object.keys(v.facts)
    expect(v.facts['trip.arrival'].value).toBe(FACTS['trip.arrival']); expect(v.facts['stay.name'].value).toBe(FACTS['stay.name'])
    expect(k.filter((x) => /^(identity|passport|work|funding|history|insurance)\.|contact\.(email|phone)/.test(x))).toEqual([])
  })
})

describe('answering from a phone', () => {
  const sent: string[] = [], inbox: object[] = []; let n = 100
  const api = createServer(async (q, r) => {
    let b = ''; for await (const x of q) b += x
    const j = JSON.parse(b); if (q.url!.endsWith('sendMessage')) { sent.push(j.text); return void r.end('{"ok":true,"result":{}}') }
    if (j.offset === -1) return void r.end('{"ok":true,"result":[]}')
    for (let i = 0; i < 40 && !inbox.length; i++) await new Promise((x) => setTimeout(x, 20)); r.end(JSON.stringify({ ok: true, result: inbox.splice(0) }))
  }), says = (text: string, chat = 7) => inbox.push({ update_id: n++, message: { date: 0, text, chat: { id: chat } } })
  beforeAll(() => new Promise<void>((r) => api.listen(0, '127.0.0.1', r))); afterAll(() => { api.closeAllConnections(); api.close() })
  it('asks there, checks the answer, ignores strangers, and cannot sign', async () => {
    const s = makeService({ telegramApi: `http://127.0.0.1:${(api.address() as AddressInfo).port}` }); s.setSettings({ channels: [{ kind: 'telegram', token: 't', chatId: '7', replies: true }] })
    const c = s.create('schengen', 'x', 'https://example.org'), ask = (g: Partial<Gate>) => s.gates.ask({ caseId: c.id, type: 'question', title: 'q', detail: '', ...g } as Gate, new AbortController().signal)
    const field = (o: object) => ({ id: '1', title: 'When were you born?', section: '', key: 'identity.dateOfBirth', input: 'date' as const, options: [], required: true, ...o })
    const done = ask({ fields: [field({}), field({ id: '2', title: 'Civil status', key: null, input: 'choice', options: ['Single', 'Married'] })] })
    await until(() => sent.some((x) => /When were you born/.test(x)))
    says('12 August 1994', 666); says('banana'); await until(() => sent.some((x) => /does not fit/.test(x)))
    says('12 August 1994'); await until(() => sent.some((x) => /Civil status/.test(x))); says('married')
    expect(await done).toEqual({ ok: true, answers: { 1: '12 August 1994', 2: 'Married' } })
    void ask({ type: 'sign', sign: { hash: 'h', button: 'Send', declarations: [], blanks: [], warnings: [] } }).catch(() => {}); says('yes'); await until(() => sent.some((x) => /Nothing to answer/.test(x)))
    expect(s.gates.list().map((g) => g.type)).toEqual(['sign']); await s.close()
  }, 20_000)
})

describe('carrying on after a stop', () => {
  it('goes back to the page it was on and keeps what it typed', async () => {
    let seed = 1, p = await fuzzPortal(seed); while (p.traits.pages < 3 || p.traits.spa || p.traits.frame) { p.close(); p = await fuzzPortal(++seed) }
    const s = makeService({}, tmp()), c = s.create('schengen', 'x', p.url); s.setFacts(c.id, FACTS)
    const gate = (g: { type: string; gate?: Gate }) => { if (g.type === 'gate' && g.gate!.type === 'question') s.answer(g.gate!.id, { ok: true, answers: Object.fromEntries(g.gate!.fields!.map((f) => [f.id, f.required ? f.options[0] ?? 'x' : ''])) }); if (g.type === 'gate' && g.gate!.type === 'sign') s.answer(g.gate!.id, { ok: true, hash: g.gate!.sign!.hash }) }
    s.events.on('event', gate); const end = finished(s, c.id); await s.run(c.id); await until(() => /\/p\/\d/.test(s.runOf(c.id)?.at ?? '')); s.stop(c.id); const first = await end
    expect(first.state).toBe('stopped'); expect(first.at).toMatch(/\/p\/\d/)
    const again = finished(s, c.id); await s.run(c.id, { resume: true }); const r = await again
    expect(r.state).toBe('done'); expect(p.submitted()).toBe(1); for (const e of first.ledger) expect(r.ledger.some((x) => x.id === e.id)).toBe(true)
    for (const f of p.fields) if (f.q.k in FACTS) expect(f.accept).toContain(p.got(f)); await s.close(); p.close()
  }, 30_000)
})
