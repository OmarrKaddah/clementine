import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bestOffer, money } from '../src/domain/bookings.ts'
import { sameOwner } from '../src/domain/sites.ts'
import type { Gate } from '../src/domain/case.ts'
import type { AppEvent } from '../src/application/ports.ts'
import { startSandbox, type Sandbox } from '../sandbox/portal.ts'
import { finished, makeService } from './helpers.ts'

describe('hands-free rules', () => {
  it('knows when two addresses belong to the same organisation', () => {
    for (const [a, b, same] of [['visas-de.tlscontact.com', 'auth.tlscontact.com', true], ['visa.vfsglobal.com', 'online.vfsglobal.com', true], ['www.gov.uk', 'evil.co.uk', false], ['apply.foo.co.uk', 'apply.bar.co.uk', false], ['a.github.io', 'b.github.io', false], ['127.0.0.1:1', '127.0.0.1:2', false], ['tlscontact.com', 'tlscontact.com.evil.net', false], ['tlscontact.com', 'mytlscontact.com', false]] as const) expect([a, b, sameOwner(a, b)]).toEqual([a, b, same])
  })
  it('picks the cheapest room that stays free to cancel long enough', () => {
    const o = ['Saver EUR 500.00\nNon-refundable', 'Short EUR 520.00\nFree cancellation until 1 January 2027', 'Flex EUR 700.00\nFree cancellation until 20 February 2027', 'Suite EUR 1,900.00\nFree cancellation until 20 February 2027']
    expect(bestOffer(o, '2027-02-23', '2027-01-21')).toBe(2); expect(bestOffer(o.slice(0, 2), '2027-02-23', '2027-01-21')).toBe(1); expect(bestOffer(o.slice(0, 1), '2027-02-23', null)).toBe(-1)
    expect(money('EUR 1,204.50')).toEqual({ amount: 1204.5, currency: 'EUR' }); expect(money('1.204,50 €')).toEqual({ amount: 1204.5, currency: 'EUR' }); expect(money('$757')).toEqual({ amount: 757, currency: 'USD' })
  })
})

const F = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'contact.email': 'mara@example.com', 'contact.phone': '+44 20 7946 0000', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.destination': 'Germany' }
describe('hands-free runs', () => {
  let box: Sandbox, base = '', drop = 0, posts = 0, killPost = false
  const srv = createServer((q, r) => {
    if (drop > 0 && q.url !== '/a' && q.url !== '/decl') { drop--; return void q.socket.destroy() } r.setHeader('content-type', 'text/html')
    if (q.method === 'POST') { posts++; if (killPost) return void q.socket.destroy(); return void r.end('<h1>Application submitted</h1>') }
    const form = (x: string) => `<h1>Apply</h1><form method="post" action="/sent"><label for=a>Surname *</label><input id=a name=a required>${x}<button>Submit application</button></form>`
    r.end(q.url === '/a' ? '<h1>Start</h1><form action="/b"><label for=e>Email *</label><input id=e name=e required><button>Next</button></form>' : q.url === '/decl' ? form('<label><input type=checkbox required> I declare that this information is true</label>') : form(''))
  })
  beforeAll(async () => { box = await startSandbox(); await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }); afterAll(async () => { srv.closeAllConnections(); srv.close(); await box.close() })
  const make = (path: string) => { const s = makeService({ sandboxUrl: box.url }), c = s.create('schengen', 'x', base + path), gates: Gate[] = []; s.events.on('event', (e: AppEvent) => { if (e.type === 'gate') gates.push(e.gate) }); s.setFacts(c.id, F); return { s, id: c.id, gates } }
  const until = async (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); expect(f()).toBe(true) }
  /** Answers the one round of questions at the start with something valid. */
  const details = (s: ReturnType<typeof makeService>, g: Gate) => s.answer(g.id, { ok: true, answers: Object.fromEntries(g.fields!.map((f) => [f.id, f.options[0] ?? (f.input === 'date' ? (/expire/i.test(f.title) ? '2034-10-22' : /issued/i.test(f.title) ? '2024-10-23' : '1994-08-12') : /country|nationality|state/i.test(f.title) ? 'Egypt' : /phone/i.test(f.title) ? '+20 100 000 0000' : 'Port Elin')])) })

  it('asks once, books inside the limit, applies and finishes without another question', async () => {
    const { s, id, gates } = make('/a'); posts = 0
    s.handsFree(id, { stayUrl: `${box.url}/stay?from=2027-02-23&to=2027-03-04`, maxPrice: 700, currency: 'EUR', send: true })
    await until(() => gates.length === 1); expect(gates[0].type).toBe('question'); details(s, gates[0])
    await until(() => !!s.get(id).auto && !s.get(id).auto!.on); expect(s.get(id).auto!.step).toBe('All done')
    expect(gates).toHaveLength(1); expect(posts).toBe(1); expect(s.get(id).bookings![0]).toMatchObject({ state: 'booked', terms: { price: 'EUR 666.00' } }); expect(s.get(id).lastRun!.unattended).toMatch(/every answer matched/); await s.close()
  }, 60_000)
  it('asks about a price above the limit', async () => {
    const { s, id, gates } = make('/a'); s.handsFree(id, { stayUrl: `${box.url}/stay?from=2027-02-23&to=2027-03-04`, maxPrice: 600, currency: 'EUR' })
    await until(() => gates.length === 1); details(s, gates[0]); await until(() => gates.length === 2); expect(gates[1].title).toBe('Approve this booking'); s.stop(id); await until(() => !s.get(id).auto!.on); await s.close()
  }, 60_000)
  it('never signs a declaration by itself', async () => {
    const { s, id, gates } = make('/decl'); posts = 0; s.handsFree(id, { send: true }); await until(() => gates.length === 1); details(s, gates[0]); await until(() => gates.length === 2)
    expect(gates[1].type).toBe('sign'); expect(posts).toBe(0); s.stop(id); await s.close()
  }, 60_000)
  it('shows the form first when a check has failed', async () => {
    const { s, id, gates } = make('/a'); posts = 0; s.setFacts(id, { 'passport.issueDate': '2017-06-01', 'passport.expiryDate': '2027-03-10' }); s.handsFree(id, { send: true }); await until(() => gates.length === 1); details(s, gates[0]);
    await until(() => gates.length === 2); expect(gates[1].type).toBe('sign'); expect(posts).toBe(0); expect(s.get(id).auto!.step).toMatch(/because of this/); s.stop(id); await s.close()
  }, 60_000)
  it('carries on after a dropped connection', async () => {
    const { s, id, gates } = make('/a'); drop = 2; const done = finished(s, id); s.events.on('event', (e: AppEvent) => { if (e.type === 'gate' && e.gate.type === 'sign') s.answer(e.gate.id, { ok: true, hash: e.gate.sign!.hash }) }); await s.run(id); expect((await done).state).toBe('done'); expect(gates.map((g) => g.type)).toEqual(['sign']); await s.close()
  }, 60_000)
  it('does not try again once something may have been sent', async () => {
    const { s, id, gates } = make('/b'); killPost = true; const done = finished(s, id); s.events.on('event', (e: AppEvent) => { if (e.type === 'gate' && e.gate.type === 'sign') s.answer(e.gate.id, { ok: true, hash: e.gate.sign!.hash }) }); await s.run(id); const r = await done
    killPost = false; expect(r.state).toBe('failed'); expect(r.error).toMatch(/may have gone through/); expect(gates.filter((g) => g.type === 'sign')).toHaveLength(1); await s.close() // Chrome itself may repeat a post the server dropped, so the presses are counted.
  }, 60_000)
})
