import type { CaseDoc } from './case.ts'
import { parseDate } from './dates.ts'
import { withDerived, type FactSheet } from './facts.ts'
import type { Pack } from './packs.ts'
import { countryName } from './countries.ts'

/** What a booking page promises, in its own words. Nothing here is guessed: no words on the page, no value. */
export interface Terms { free: boolean; /** Last day it can be cancelled without a fee. */ cancelBy: string | null; quote: string; price: string | null; payNow: boolean | null; nonRefundable: boolean }
export interface Booking { id: string; kind: 'hotel' | 'flight'; url: string; state: 'open' | 'booked' | 'cancelled' | 'stopped'; at: string; name?: string; terms?: Terms; reference?: string; reminded?: boolean }
export interface TripNeeds { ready: boolean; nights: { from: string; to: string } | null; flight: boolean; holdUntil: string | null; stayLink: string | null; flightLink: string | null }

const DAY = 864e5, add = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10)
const MONEY = /(?:[€£$]|\b(?:EUR|USD|GBP|EGP|SAR|AED|CHF)\b) ?\d[\d,. ]*\d|\b\d[\d,.]*\d ?(?:€|EUR|USD|GBP|EGP|SAR|AED|CHF)\b/
const DATE = /\d{4}-\d\d-\d\d|\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}(?:st|nd|rd|th)? (?:of )?[A-Z][a-z]{2,8}\.?(?:,? \d{4})?|[A-Z][a-z]{2,8}\.? \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?/
/** Reads the cancellation terms off a booking page. `checkIn` fills in the year, and turns "3 days before arrival" into a date. */
export function readTerms(text: string, checkIn: string | null): Terms {
  const t = text.replace(/[\u00a0\t ]+/g, ' '), lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean)
  const not = /non[- ]?refundable|not refundable|no refunds?\b|cannot be (?:refunded|cancell?ed)|no free cancell?ation/i
  const promise = /free cancell?ation|cancel(?:lation)? (?:is )?(?:for free|free of charge|at no (?:cost|charge)|without (?:a )?(?:fee|charge|penalty))|fully refundable|kostenlose stornierung|annulation gratuite/i
  let free = false, cancelBy: string | null = null, quote = ''
  for (const l of lines) {
    if (!promise.test(l) || not.test(l) || l.length > 400) continue
    const s = l.match(new RegExp(`[^.]*(?:${promise.source})(?:[^.]|\\.(?=\\d))*`, 'i'))?.[0].trim() ?? l
    if (!free) { free = true; quote = s }
    const after = s.slice(s.search(promise)), d = after.match(DATE)?.[0]
    let iso: string | null = null
    if (d) { const y = /\d{4}/.test(d) ? d : checkIn ? `${d} ${checkIn.slice(0, 4)}` : ''; iso = y ? parseDate(y.replace(/(\d)(st|nd|rd|th)\b/, '$1'))?.iso ?? null : null; if (iso && !/\d{4}/.test(d) && checkIn && iso > checkIn) iso = `${+iso.slice(0, 4) - 1}${iso.slice(4)}` }
    else { const n = after.match(/(\d{1,3}) (day|hour)s? (?:before|prior)/i); if (n && checkIn) iso = add(checkIn, -(/day/i.test(n[2]) ? +n[1] : Math.ceil(+n[1] / 24))) }
    // "Before 21 February" ends on the 20th.
    if (iso && d && /\bbefore\b/i.test(after.slice(0, after.indexOf(d)))) iso = add(iso, -1)
    if (iso && (!cancelBy || iso < cancelBy)) { cancelBy = iso; quote = s }
  }
  const total = lines.find((l) => /\b(total|price for|amount)\b/i.test(l) && MONEY.test(l)) ?? lines.find((l) => MONEY.test(l))
  return { free, cancelBy, quote: quote.slice(0, 240), price: total?.match(MONEY)?.[0].trim() ?? null, nonRefundable: lines.some((l) => not.test(l)), payNow: /no pre-?payment|pay at the (?:property|hotel)|pay (?:on arrival|later)|nothing to pay (?:now|today)/i.test(t) ? false : /pay now|charged (?:now|today|immediately)|pre-?payment (?:is )?(?:needed|required)|payment is taken/i.test(t) ? true : null }
}
/** Why a page may not be booked. Empty means it is free to cancel. */
export function refuse(t: Terms): string | null {
  if (t.nonRefundable) return 'This page says the booking, or part of it, cannot be refunded.'
  if (!t.free) return 'This page does not promise free cancellation.'
  if (!t.cancelBy) return 'This page promises free cancellation but does not say until when.'
  return null
}

/** "EUR 1,204.50" and "$757" as an amount and a currency. */
export function money(s: string | null): { amount: number; currency: string } | null {
  const n = s?.match(/\d[\d,. ]*/)?.[0].trim(); if (!s || !n) return null
  const cents = n.match(/[.,](\d{2})$/), amount = +n.slice(0, cents ? -3 : undefined).replace(/\D/g, '') + (cents ? +cents[1] / 100 : 0)
  return { amount, currency: /€|EUR/.test(s) ? 'EUR' : /£|GBP/.test(s) ? 'GBP' : /\$|USD/.test(s) ? 'USD' : s.match(/[A-Z]{3}/)?.[0] ?? '' }
}
/** The cheapest offer that is free to cancel, preferring one that stays so until a decision can be expected. */
export function bestOffer(offers: string[], checkIn: string | null, holdUntil: string | null): number {
  const ok = offers.map((t, i) => ({ i, t: readTerms(t, checkIn) })).filter((x) => !x.t.nonRefundable && x.t.free).map((x) => ({ ...x, late: !!holdUntil && !!x.t.cancelBy && x.t.cancelBy < holdUntil, sum: money(x.t.price)?.amount ?? Infinity }))
  return ok.sort((a, b) => Number(a.late) - Number(b.late) || a.sum - b.sum)[0]?.i ?? -1
}

/** What the visa file still needs, and how long a booking must stay free to cancel: until a decision can be expected. */
export function tripNeeds(pack: Pack, sheet: FactSheet, docs: Pick<CaseDoc, 'type'>[], appointment: string | null, today = new Date().toISOString().slice(0, 10)): TripNeeds {
  const f = withDerived(sheet), v = (k: string) => (f[k] ? String(f[k].value) : null), a = v('trip.arrival'), d = v('trip.departure')
  const none = { ready: false, nights: null, flight: false, holdUntil: null, stayLink: null, flightLink: null }
  if (!a || !d || a >= d) return none
  const has = docs.some((x) => x.type === 'hotel' || x.type === 'invitation'), from = v('stay.checkIn'), to = v('stay.checkOut')
  const nights = !has || !from || !to ? (has ? null : { from: a, to: d }) : from > a ? { from: a, to: from } : to < d ? { from: to, to: d } : null
  const wait = pack.rules.find((r) => r.id === 'apply-window'), days = wait && 'minDays' in wait ? wait.minDays : 15
  const until = add(appointment ?? add(today, 14), days), holdUntil = until < a ? until : add(a, -1)
  const where = [(v('stay.city') ?? v('trip.city') ?? '').split(/,| and /)[0].trim(), v('trip.destination') ? countryName(v('trip.destination')!) : ''].filter(Boolean).join(', '), q = (o: Record<string, string>) => new URLSearchParams(o).toString()
  return { ready: true, nights, flight: !docs.some((x) => x.type === 'flight'), holdUntil,
    stayLink: nights && where ? `https://www.booking.com/searchresults.html?${q({ ss: where, checkin: nights.from, checkout: nights.to, group_adults: '1', no_rooms: '1', nflt: 'fc=2' })}` : null,
    flightLink: where ? `https://www.google.com/travel/flights?${q({ q: `Flights from ${v('contact.city') ?? (v('contact.country') ? countryName(v('contact.country')!) : '')} to ${where} on ${a} through ${d}` })}` : null }
}
/** Bookings whose free cancellation ends within three days and which nobody has been told about. */
export const dueReminders = (b: Booking[], today = new Date().toISOString().slice(0, 10)) => b.filter((x) => x.state === 'booked' && !x.reminded && x.terms?.cancelBy && x.terms.cancelBy >= today && x.terms.cancelBy <= add(today, 3))
