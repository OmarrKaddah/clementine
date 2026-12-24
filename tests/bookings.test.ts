import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dueReminders, readTerms, refuse, tripNeeds } from '../src/domain/bookings.ts'
import { paperHtml } from '../src/domain/papers.ts'
import type { Gate } from '../src/domain/case.ts'
import type { AppEvent } from '../src/application/ports.ts'
import { startSandbox, type Sandbox } from '../sandbox/portal.ts'
import { finished, makeService } from './helpers.ts'

describe('reading cancellation terms', () => {
  const T: [string, string | null, string | null][] = [
    ['Free cancellation until 20 February 2027', '2027-02-20', null], ['Free cancellation before February 21, 2027', '2027-02-20', null], ['Free cancellation before 21 Feb', '2027-02-20', null],
    ['You can cancel for free up to 3 days before arrival.', '2027-02-20', null], ['Cancellation is free of charge until 48 hours before check-in', '2027-02-21', null], ['Fully refundable before Sat, Feb 20', '2027-02-19', null],
    ['Kostenlose Stornierung bis 20.02.2027', '2027-02-20', null], ['Free cancellation • No prepayment needed – pay at the property', null, 'until when'],
    ['Non-refundable', null, 'refunded'], ['No free cancellation', null, 'refunded'], ['Great location near the river', null, 'does not promise'], ['Free cancellation until 20 February 2027\nThis special offer is non-refundable', '2027-02-20', 'refunded'],
  ]
  for (const [text, by, no] of T) it(text.slice(0, 60), () => { const t = readTerms(text, '2027-02-23'); expect(t.cancelBy).toBe(by); if (no) expect(refuse(t)).toMatch(no); else expect(refuse(t)).toBeNull() })
  it('takes the earliest date when a page gives two', () => { expect(readTerms('Free cancellation until 20 February 2027\nRoom 2: free cancellation until 10 February 2027', '2027-02-23').cancelBy).toBe('2027-02-10') })
  it('reminds once, three days ahead', () => { const b = { id: 'a', kind: 'hotel' as const, url: '', state: 'booked' as const, at: '', terms: readTerms('Free cancellation until 20 February 2027', '2027-02-23') }; expect(dueReminders([b], '2027-02-16')).toHaveLength(0); expect(dueReminders([b], '2027-02-17')).toHaveLength(1); expect(dueReminders([{ ...b, reminded: true } as never], '2027-02-17')).toHaveLength(0); expect(dueReminders([{ ...b, state: 'cancelled' as const }], '2027-02-18')).toHaveLength(0) })
})

describe('booking a stay', () => {
  let box: Sandbox; beforeAll(async () => { box = await startSandbox() }); afterAll(() => box.close())
  const facts = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'contact.email': 'mara@example.com', 'contact.phone': '+44 20 7946 0000', 'contact.country': 'Egypt', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.destination': 'Germany', 'trip.city': 'Bonn', 'trip.purpose': 'tourism', 'trip.entries': 'single' }
  it('refuses a saver rate it was sent to, then books the flexible one after approval and files the confirmation', async () => {
    const s = makeService({ sandboxUrl: box.url }), c = s.create('schengen', 'Bonn'); s.setFacts(c.id, facts)
    const need = s.view(s.get(c.id)).trip; expect(need.nights).toEqual({ from: '2027-02-23', to: '2027-03-04' }); expect(need.stayLink).toContain('nflt=fc%3D2'); expect(need.stayLink).toContain('checkin=2027-02-23')
    const page = () => (s as never as { runners: Map<string, { portal: { page: import('playwright').Page } }> }).runners.get(c.id)!.portal.page, gates: Gate[] = []
    s.events.on('event', async (e: AppEvent) => {
      if (e.type !== 'gate') return; const g = e.gate; gates.push(g)
      if (g.type === 'stuck') return void page().goto(`${box.url}/stay?from=2027-02-23&to=2027-03-04`)
      if (g.type === 'sign') return void s.answer(g.id, { ok: true, hash: g.sign!.hash })
    })
    const done = finished(s, c.id); await s.book(c.id, { url: `${box.url}/stay/guest?rate=fixed&from=2027-02-23&to=2027-03-04` }); const run = await done
    expect(run.now).toMatch(/^Booked\. Reference HL-/); expect(gates.map((g) => g.title)).toContain('This booking is not free to cancel')
    const sign = gates.find((g) => g.type === 'sign')!; expect(sign.title).toBe('Approve this booking'); expect(sign.sign!.terms).toMatchObject({ cancelBy: '2027-02-20', price: 'EUR 666.00', payNow: false })
    for (let i = 0; i < 100 && s.get(c.id).bookings![0].state !== 'booked'; i++) await new Promise((r) => setTimeout(r, 100))
    const v = s.view(s.get(c.id)); expect(v.bookings![0]).toMatchObject({ state: 'booked', name: 'Hotel Harbour Light', terms: { cancelBy: '2027-02-20' } }); expect(v.lastRun).toBeUndefined()
    expect(v.docs.map((d) => d.type)).toContain('hotel'); expect(v.facts['stay.checkIn'].value).toBe('2027-02-23'); expect(v.facts['stay.checkOut'].value).toBe('2027-03-04'); expect(v.facts['stay.postalCode'].value).toBe('20100'); expect(v.facts['stay.reference'].value).toBe(run.reference); expect(v.trip.nights).toBeNull()
    s.setPlan(c.id, { '2027-02-25': 'Beethoven House and the old town', nonsense: 'x' }); expect(s.get(c.id).plan).toEqual({ '2027-02-25': 'Beethoven House and the old town' })
    const pdf = (await s.paperPdf(c.id, 'itinerary')).pdf; expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    s.setBooking(c.id, v.bookings![0].id, 'cancelled'); expect(s.view(s.get(c.id)).docs.some((d) => d.type === 'hotel')).toBe(false); expect(s.view(s.get(c.id)).trip.nights).not.toBeNull()
    await s.close()
  }, 60_000)
  it('writes only what the file holds', async () => {
    const s = makeService(), c = s.create('schengen', 'Bonn'); s.setFacts(c.id, facts); const h = paperHtml('letter', s.get(c.id), '2026-12-23').html
    expect(h).toContain('I am applying for a single-entry visa to visit Germany as a tourist, from 23 February 2027 to 4 March 2027.'); expect(h).not.toMatch(/undefined|null|I work as|staying at|insurance|paying/); await s.close()
  })
  it('asks for the hold to last until a decision can be expected', () => { const s = makeService(), c = s.create('schengen'); s.setFacts(c.id, facts); expect(tripNeeds(s.packs.find((p) => p.id === 'schengen')!, s.get(c.id).sheet, [], '2027-01-12').holdUntil).toBe('2027-01-27'); void s.close() })
})
