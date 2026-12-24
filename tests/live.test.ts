import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { countryCode } from '../src/domain/countries.ts'
import type { Gate } from '../src/domain/case.ts'
import { makeService } from './helpers.ts'
import { videxPage } from './fixtures/live/videx.ts'

/** Pages rebuilt from what live portals showed on 23 December 2026. Each one broke Clementine before it was added here. */
const page = (n: string) => readFileSync(new URL(`./fixtures/live/${n}.html`, import.meta.url), 'utf8')
const srv = createServer((q, r) => { const n = q.url!.split('?')[0].slice(1); r.setHeader('content-type', 'text/html'); if (n === 'cloudflare') { r.statusCode = 403; return void r.end('<title>Just a moment...</title><h2>Performing security verification</h2><script>setTimeout(()=>{location="/tls-form"},900)</script>') } if (n === 'vfs') { r.statusCode = 403; return void r.end('Your request was blocked.') } if (n === 'videx') return void r.end(videxPage()); if (/^c\//.test(n)) return void r.end(`<h1>${n}</h1><p>centre</p>`); try { r.end(page(n)) } catch { r.end('<h1>Application submitted</h1>') } })
let base = ''; beforeAll(async () => { await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }); afterAll(() => { srv.closeAllConnections(); srv.close() })
const F = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara', 'identity.nationality': 'Egypt', 'identity.dateOfBirth': '1994-08-12', 'passport.number': 'U48213906', 'passport.type': 'ordinary', 'contact.email': 'mara@example.com', 'trip.arrival': '2027-03-04' }
async function open(name: string) {
  const s = makeService(), c = s.create('schengen', name, `${base}/${name}`), gates: Gate[] = []; s.setFacts(c.id, name === 'videx' ? MARA : F); s.events.on('event', (e) => { if (e.type === 'gate') gates.push(e.gate) }); await s.run(c.id)
  const pg = () => (s as never as { runners: Map<string, { portal: { page: import('playwright').Page } }> }).runners.get(c.id)!.portal.page
  const gate = async (n = 1) => { for (let i = 0; i < 300 && gates.length < n; i++) await new Promise((r) => setTimeout(r, 40)); return gates[n - 1] }
  return { s, id: c.id, pg, gate, end: async () => { s.stop(c.id); await s.close() } }
}
const MARA: Record<string, string> = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'identity.dateOfBirth': '1994-08-12', 'identity.placeOfBirth': 'Port Elin', 'identity.countryOfBirth': 'Egypt', 'identity.sex': 'female', 'identity.maritalStatus': 'single', 'identity.nationality': 'Egypt', 'work.occupation': 'Teacher', 'work.employer': 'Elin Harbour School', 'work.street': 'Quay Road', 'work.houseNumber': '9', 'work.city': 'Port Elin', 'work.postalCode': '4420', 'work.country': 'Egypt', 'contact.street': 'Harbour Street', 'contact.houseNumber': '14', 'contact.city': 'Port Elin', 'contact.postalCode': '4417', 'contact.country': 'Egypt', 'contact.email': 'mara.linden@example.com', 'contact.phone': '+20 100 000 0000', 'passport.type': 'ordinary', 'passport.number': 'U48213906', 'passport.issueDate': '2024-10-23', 'passport.expiryDate': '2034-10-22', 'passport.issuingCountry': 'Egypt', 'passport.issuedBy': 'MOI Port Elin', 'trip.purpose': 'tourism', 'trip.entries': 'single', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.destination': 'Germany', 'trip.firstEntry': 'Germany', 'stay.kind': 'hotel', 'stay.name': 'Pension Lindenhof', 'stay.address': 'Gartenstrasse 14', 'stay.city': 'Bonn', 'stay.postalCode': '53111', 'stay.phone': '+49 228 555 0110', 'funding.payer': 'self', 'funding.means': 'card', 'history.fingerprints': 'no' }
describe('live portals', () => {
  it('India: answers the pop-up first, then the form behind it, and fills the locked date', async () => {
    const x = await open('india'), g = await x.gate()
    expect(g.type).toBe('question'); expect(g.fields!.map((f) => f.title)).toEqual(['Port Of Arrival'])
    x.s.answer(g.id, { ok: true, answers: { [g.fields![0].id]: 'DELHI AIRPORT' } }); const c = await x.gate(2); expect(c.type).toBe('captcha')
    const v = await x.pg().evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>('#reg input,#reg select')].map((e) => [e.name, e.type === 'checkbox' ? String(e.checked) : e.value])))
    expect(v).toEqual({ nat: 'EGYPT', ptype: 'ORDINARY PASSPORT', port: 'DELHI AIRPORT', dob: '12/08/1994', em: 'mara@example.com', em2: 'mara@example.com', arr: '04/03/2027', cap: '', ok: 'false' }); await x.end()
  }, 30_000)
  it('TLScontact: asks which centre instead of taking the first, and refuses the cookies', async () => {
    const x = await open('tls-centres'), g = await x.gate(); expect(g.title).toBe('The page offers a choice'); expect(await x.pg().title()).toBe('denied'); expect(x.pg().url()).toMatch(/tls-centres$/); await x.end()
  }, 20_000)
  it('TLScontact: the quiet reCAPTCHA badge is not a person check', async () => { const x = await open('tls-form'); for (let i = 0; i < 200 && x.s.runOf(x.id)!.state !== 'done'; i++) await new Promise((r) => setTimeout(r, 40)); expect(x.s.runOf(x.id)!.state).toBe('done'); expect(await x.gate(0)).toBeUndefined(); await x.end() }, 20_000)
  it('TLScontact France: waits out the security page', async () => { const x = await open('cloudflare'); for (let i = 0; i < 300 && x.s.runOf(x.id)!.state !== 'done'; i++) await new Promise((r) => setTimeout(r, 40)); expect(x.s.runOf(x.id)!.state).toBe('done'); await x.end() }, 20_000)
  it('VFS: says it was refused and points to your own Chrome', async () => { const x = await open('vfs'), g = await x.gate(); expect(g.type).toBe('refused'); expect(g.detail).toMatch(/own Chrome/); await x.end() }, 20_000)
  it('VIDEX: leaves the box for a second nationality empty', async () => { const x = await open('videx-second'); for (let i = 0; i < 200 && x.s.runOf(x.id)!.state !== 'done'; i++) await new Promise((r) => setTimeout(r, 40)); expect(await x.pg().title()).toBe('Ägypten|---'); await x.end() }, 20_000)
  it('VIDEX: fills the whole form the way the site accepts it', async () => {
    const x = await open('videx'), g = await x.gate(); expect(g.fields!.map((f) => f.title)).toEqual(['Are you applying for yourself?'])
    x.s.answer(g.id, { ok: true, answers: { [g.fields![0].id]: 'Yes' } }); for (let i = 0; i < 300 && x.s.runOf(x.id)!.state !== 'done'; i++) await new Promise((r) => setTimeout(r, 40))
    const out = await x.pg().evaluate(() => (window as never as { out: Record<string, string> }).out), at = (k: string) => Object.entries(out).filter(([q]) => q.endsWith(k)).map(([, v]) => v)
    expect(Object.values(out).filter((v) => /WRONG/.test(v))).toEqual([]); expect(Object.keys(out)).toHaveLength(47)
    // Read live: the plus sign is refused, 00 is accepted. The hotel's contact person is not the traveller. Every date follows the page.
    expect(at('Telephone/mobile number:')).toEqual(['00201000000000', '00492285550110']); expect(at('provided by the applicant:')).toEqual(['Credit card']); expect(at('Family name:')).toEqual(['LINDEN']); expect(at('company or hotel:')).toEqual(['PENSION LINDENHOF']); expect(at('Schengen area:')).toEqual(['23.02.2027'])
    expect(at('Street:')).toEqual(['QUAY ROAD', 'HARBOUR STREET', 'GARTENSTRASSE']); expect(at('House number:')).toEqual(['9', '14', '14'])
    await x.end()
  }, 30_000)
  it('reads the country names those portals use', () => { for (const [n, c] of Object.entries({ 'CHINA-CHINA': 'CHN', 'CHINA- SAR HONGKONG': 'HKG', 'CHINA- SAR MACAU': 'MAC', "COTE D\\'IVOIRE": 'CIV', 'EAST TIMOR (DEMOCRATIC REPUBLIC OF)': 'TLS', 'WEST SAMOA': 'WSM', 'NIUE ISLAND': 'NIU', 'TURKS AND CAICOS ISL': 'TCA', 'VATICAN CITY STATE ( HOLY SEE)': 'VAT', 'REPUBLIC OF KOREA': 'KOR', 'MICRONESIA (FEDERATED STATES OF)': 'FSM', 'Taiwan **': 'TWN', 'Palästinen. Autonomiebehörde': 'PSE', 'REPUBLIC OF NORTH MACEDONIA': 'MKD', PALESTINE: 'PSE', BRUNEI: 'BRN', LAOS: 'LAO', TANZANIA: 'TZA' })) expect([n, countryCode(n)]).toEqual([n, c]) })
})
