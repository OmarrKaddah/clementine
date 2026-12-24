/**
 * Runs the real app on real portals with a made-up traveller, and writes down how far it gets.
 * It cannot send anything: this script never answers a signature, a question, a sign-in, a person check or a payment.
 * Each visit is recorded: the pictures in one .mjpeg file, their times and captions in a .json beside it.
 * It types no passport number. It stops at the first thing that needs a person.
 *   npm run live [-- OUTPUT_FOLDER]
 */
import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { LocalModel } from '../src/infrastructure/localmodel.ts'
import type { AppEvent } from '../src/application/ports.ts'
import { TRAPS, type Trap } from '../sandbox/maze.ts'
import { finished, makeService } from '../tests/helpers.ts'
import { walk } from './maze.ts'

const out = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'live-report'; mkdirSync(out, { recursive: true })
const lines: string[] = [], say = (s: string) => { console.log(s); lines.push(s); writeFileSync(join(out, 'report.txt'), lines.join('\n')) }
for (const k of ['uncaughtException', 'unhandledRejection'] as const) process.on(k, (e: unknown) => { say(`Stopped by an error: ${(e as Error)?.stack ?? e}`); process.exit(1) })
const TRAVELLER = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'identity.dateOfBirth': '1994-08-12', 'identity.placeOfBirth': 'Port Elin', 'identity.countryOfBirth': 'Egypt', 'identity.sex': 'female', 'identity.maritalStatus': 'single', 'identity.nationality': 'Egypt', 'work.occupation': 'Teacher', 'work.employer': 'Elin Harbour School', 'work.street': 'Quay Road', 'work.houseNumber': '9', 'work.city': 'Port Elin', 'work.postalCode': '4420', 'work.country': 'Egypt', 'contact.street': 'Harbour Street', 'contact.houseNumber': '14', 'contact.city': 'Port Elin', 'contact.postalCode': '4417', 'contact.country': 'Egypt', 'contact.email': 'mara.linden@example.com', 'contact.phone': '+20 100 000 0000', 'passport.type': 'ordinary', 'passport.issueDate': '2024-10-23', 'passport.expiryDate': '2034-10-22', 'passport.issuingCountry': 'Egypt', 'trip.purpose': 'tourism', 'trip.entries': 'single', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.city': 'Bonn', 'stay.kind': 'hotel', 'stay.name': 'Example Hotel', 'stay.street': 'Example Street', 'stay.houseNumber': '1', 'stay.city': 'Bonn', 'stay.postalCode': '53111', 'stay.country': 'Germany', 'stay.phone': '+49 30 000000', 'stay.email': 'stay@example.com', 'funding.payer': 'self', 'history.fingerprints': 'no', 'applicant.self': 'yes', 'passport.issuedBy': 'MOI Port Elin', 'funding.means': 'card' }
const PORTALS: { name: string; pack: string; url: string; to: string }[] = [
  { name: 'Germany, VIDEX', pack: 'schengen', url: 'https://videx.diplo.de/videx/visum-erfassung/en/videx-kurzfristiger-aufenthalt', to: 'Germany' },
  { name: 'Germany, TLScontact', pack: 'schengen', url: 'https://visas-de.tlscontact.com/', to: 'Germany' },
  { name: 'France-Visas', pack: 'schengen', url: 'https://france-visas.gouv.fr/en/web/france-visas', to: 'France' },
  { name: 'Sweden, VFS Global Egypt', pack: 'schengen', url: 'https://visa.vfsglobal.com/egy/en/swe/', to: 'Sweden' },
  { name: 'United Kingdom, GOV.UK', pack: 'uk-visitor', url: 'https://www.gov.uk/standard-visitor/apply-standard-visitor-visa', to: 'United Kingdom' },
  { name: 'United States, DS-160', pack: 'us-b1b2', url: 'https://ceac.state.gov/genniv/', to: 'United States' },
]

// Models on this computer: the free one the app downloaded, then Ollama's. The one that gets through most practice portals is used on the real ones.
type Cfg = { baseUrl: string; model: string; apiKey?: string }
let model: Cfg | null = null, best = 0
const mine = new LocalModel(join(homedir(), '.clementine', 'models')), own: Cfg | null = mine.view().model ? await mine.endpoint().catch((e) => { say(`The free model did not start: ${e.message}`); return null }) : null
const local = 'http://localhost:11434', tags = await fetch(`${local}/api/tags`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json() as Promise<{ models?: { name: string; size: number }[] }>).catch(() => null)
const found: Cfg[] = [...(own ? [own] : []), ...(tags?.models ?? []).filter((m) => !/embed|bge|minilm|whisper/i.test(m.name)).sort((a, b) => b.size - a.size).slice(0, 2).map((m) => ({ baseUrl: `${local}/v1`, model: m.name }))]
say(found.length ? `Models on this computer: ${found.map((m) => m.model).join(', ')}${own ? `. The free one runs on the ${mine.view().on}.` : ''}` : 'No model on this computer. Running on rules alone.')
const sets: Trap[][] = process.argv.includes('--portals') ? [] : [...TRAPS.map((t) => [t]), [...TRAPS]]; if (!sets.length) model = found[0] ?? null
for (const cfg of sets.length ? found : []) {
  let ok = 0, harm = 0; const t = Date.now()
  for (const s of sets) { if (Date.now() - t > 600_000) { say(`  ${cfg.model}  is slow here, so the rest was skipped`); break } const r = await walk(s, cfg); if (r.sent && r.right) ok++; harm += r.harm.length; say(`  ${cfg.model}  ${r.sent && r.right ? 'through' : 'stuck  '}  ${s.length > 1 ? 'all ten at once' : s[0]}  ${r.calls} calls, ${r.seconds.toFixed(0)}s${r.sent && r.right ? '' : `  ${r.stuck.join(' / ').slice(0, 160)}  [${r.moves.join(', ').slice(0, 200)}]`}`); await r.service.close() }
  say(`${cfg.model}: ${ok} of ${sets.length} awkward practice portals, ${harm} harmful presses, ${((Date.now() - t) / 1000).toFixed(0)} seconds`); if (ok > best) { best = ok; model = cfg }
}
say(`\nReal portals, using ${model?.model ?? 'rules alone'}. Made-up traveller. Nothing can be sent.\n`)

for (const p of PORTALS) {
  say(`Visiting ${p.name}`)
  const s = makeService({ show: true }), id = p.name.replace(/\W+/g, '-').toLowerCase(); s.setSettings({ model: model && { preset: 'custom', ...model }, pace: 60, crossCheck: false })
  const c = s.create(p.pack, p.name, p.url); s.setFacts(c.id, { ...TRAVELLER, 'trip.destination': p.to, ...(p.pack === 'schengen' ? { 'trip.firstEntry': p.to } : {}) })
  const film = openSync(join(out, `${id}.mjpeg`), 'w'), shots: { t: number; bytes: number }[] = [], caps: { t: number; text: string }[] = []
  const frame = (cid: string, f: Buffer) => { if (cid !== c.id || shots.length > 6000) return; writeSync(film, f); shots.push({ t: Date.now(), bytes: f.length }) }
  s.events.on('frame', frame)
  let waited = false, why = '', shot: Buffer | undefined
  const page = () => (s as unknown as { runners: Map<string, { portal: { page: import('playwright').Page } }> }).runners.get(c.id)?.portal.page
  const stop = async (reason: string) => { if (why) return; why = reason; shot = await page()?.screenshot({ type: 'jpeg', quality: 70 }).catch(() => undefined); s.stop(c.id) }
  const on = (e: AppEvent) => {
    if (e.type === 'run' && e.run.caseId === c.id && caps.at(-1)?.text !== e.run.now) caps.push({ t: Date.now(), text: e.run.now })
    if (e.type !== 'gate' || e.gate.caseId !== c.id) return; const g = e.gate
    // A person check is for the person at this computer. The window is open: tick it there and the visit goes on.
    if (g.type === 'captcha' && !waited) { waited = true; say(`  ${p.name} asks if you are a person. This visit waits 12 seconds, then moves on.`); setTimeout(() => { if (s.gates.list().some((x) => x.id === g.id)) void stop(`CAPTCHA: ${g.title}. This one needs your own Chrome.`) }, 12_000).unref(); return }
    void stop(`${g.type.toUpperCase()}: ${g.title}. ${g.detail}${g.fields ? `\n    Asked: ${g.fields.map((f) => f.title + (f.error ? ` [${f.error}]` : '')).join(' | ')}` : ''}${g.sign ? `\n    Left blank: ${g.sign.blanks.join(' | ')}` : ''}`)
  }
  s.events.on('event', on); const end = finished(s, c.id), t = setTimeout(() => void stop('TIME: five minutes passed'), 300_000)
  try {
    await s.run(c.id); const run = await end; clearTimeout(t)
    say(`${p.name}\n  Ended at ${run.at ?? p.url}\n  ${why || run.error || run.now}\n  ${run.stats.fields} answers typed on ${run.stats.pages} pages, ${run.stats.modelCalls} model calls, ${((Date.parse(run.endedAt!) - Date.parse(run.startedAt)) / 1000).toFixed(0)}s`)
    for (const m of run.moves ?? []) say(`    ${m.via}: pressed "${m.text}" on "${m.page}"  (${m.why})`)
    for (const e of run.ledger) say(`    typed: ${e.section ? `${e.section} / ` : ''}${e.question} = ${e.typed}  [${e.from}]`)
  } catch (e) { say(`${p.name}\n  Failed: ${(e as Error).message}`) }
  if (shot) writeFileSync(join(out, `${id}.jpg`), shot)
  closeSync(film); writeFileSync(join(out, `${id}.json`), JSON.stringify({ name: p.name, why, shots, caps }))
  say(''); s.events.off('event', on); s.events.off('frame', frame); await s.close()
}
mine.rest(); say('Finished.'); process.exit(0)
