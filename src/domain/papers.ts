import { DOC_LABEL, type DocType } from './documents.ts'
import { countryName } from './countries.ts'
import type { Booking } from './bookings.ts'
import type { Case } from './case.ts'
import { longDate, tripDays } from './calendar.ts'
import { withDerived } from './facts.ts'

/** Papers the applicant signs. Every sentence comes from their own file. A detail that is missing leaves its sentence out. */
export type PaperKind = 'letter' | 'itinerary' | 'index'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const PURPOSE: Record<string, string> = { tourism: 'as a tourist', business: 'on business', family: 'to visit family or friends', study: 'to study', culture: 'for a cultural event', sports: 'for a sports event', medical: 'for medical treatment', official: 'on an official visit', transit: 'in transit' }

export function paperHtml(kind: PaperKind, c: Pick<Case, 'sheet' | 'docs'> & { plan?: Record<string, string>; bookings?: Booking[] }, today = new Date().toISOString().slice(0, 10)): { title: string; html: string } {
  const f = withDerived(c.sheet), v = (k: string) => (f[k] ? String(f[k].value) : ''), land = (k: string) => (v(k) ? countryName(v(k)) : '')
  const name = v('identity.fullName'), a = v('trip.arrival'), d = v('trip.departure'), to = land('trip.destination'), stay = [v('stay.name'), v('stay.address'), [v('stay.postalCode'), v('stay.city')].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const p = (s: string | false | '') => (s ? `<p>${esc(s)}</p>` : ''), row = (k: string, x: string) => (x ? `<tr><th>${esc(k)}</th><td>${esc(x)}</td></tr>` : '')
  const who = `<div class="who">${[name, v('contact.addressLine'), [v('contact.postalCode'), v('contact.city')].filter(Boolean).join(' '), land('contact.country'), v('contact.email'), v('contact.phone')].filter(Boolean).map((x) => `<div>${esc(x)}</div>`).join('')}</div>`
  const files = c.docs.map((x) => ({ label: DOC_LABEL[x.type as DocType], name: x.name }))
  let title = '', body = ''
  if (kind === 'letter') {
    title = 'Cover letter'
    const payer = v('funding.payer')
    body = who + `<p>${longDate(today)}</p><p>To the visa section${to ? `<br>${esc(to)}` : ''}</p><p><b>Visa application${name ? `, ${esc(name)}` : ''}</b></p><p>Dear Sir or Madam,</p>`
      + p(to && a && d && `I am applying for a ${v('trip.entries') === 'multiple' ? 'multiple-entry' : v('trip.entries') === 'single' ? 'single-entry' : 'short-stay'} visa to visit ${to}${PURPOSE[v('trip.purpose')] ? ` ${PURPOSE[v('trip.purpose')]}` : ''}, from ${longDate(a)} to ${longDate(d)}.`)
      + p(stay && `I will be staying at ${stay}.${v('stay.reference') ? ` The reservation number is ${v('stay.reference')}.` : ''}`)
      + p(v('work.occupation') && `I work as ${/^[aeiou]/i.test(v('work.occupation')) ? 'an' : 'a'} ${v('work.occupation').toLowerCase()}${v('work.employer') ? ` at ${v('work.employer')}` : ''}${v('work.city') ? ` in ${v('work.city')}` : ''}${v('work.startDate') ? `, since ${longDate(v('work.startDate'), { day: undefined })}` : ''}.`)
      + p(payer === 'self' && `I am paying for the trip myself.${c.docs.some((x) => x.type === 'bank') ? ' My bank statement is enclosed.' : ''}`)
      + p(v('insurance.provider') && `My travel medical insurance is with ${v('insurance.provider')}${v('insurance.coverage') ? ` and covers ${v('insurance.coverage')}` : ''}${v('insurance.from') && v('insurance.to') ? `, from ${longDate(v('insurance.from'))} to ${longDate(v('insurance.to'))}` : ''}.`)
      + p(d && land('contact.country') && `I will leave on ${longDate(d)} and return home to ${land('contact.country')}.`)
      + (files.length ? '<p>The documents listed in the enclosed index support this application.</p>' : '') + `<p>Yours faithfully,</p><div class="sign"></div>${p(name)}`
  } else if (kind === 'itinerary') {
    title = 'Travel itinerary'
    const days = tripDays(a, d)
    body = `<h1>Travel itinerary</h1><table class="facts">${row('Traveller', name)}${row('Destination', to)}${row('Dates', a && d ? `${longDate(a)} to ${longDate(d)}` : '')}${row('Staying at', stay)}${row('Reservation', v('stay.reference'))}</table><table class="days"><tr><th>Date</th><th>Plan</th><th>Night</th></tr>${days.map((x, i) => {
      const own = c.plan?.[x]?.trim(), base = i === 0 ? `Arrive in ${v('stay.city') || to}` : i === days.length - 1 ? `Leave ${v('stay.city') || to}${land('contact.country') ? ` for ${land('contact.country')}` : ''}` : ''
      const inside = v('stay.checkIn') && v('stay.checkOut') ? x >= v('stay.checkIn') && x < v('stay.checkOut') : i < days.length - 1
      return `<tr><td>${longDate(x, { weekday: 'short', year: undefined, month: 'short' })}</td><td>${esc([base, own].filter(Boolean).join('. ') || v('trip.city') || v('stay.city') || to)}</td><td>${i < days.length - 1 && inside ? esc(v('stay.name')) : ''}</td></tr>` }).join('')}</table>`
  } else {
    title = 'Document index'
    body = `<h1>Documents enclosed</h1>${name ? p(`${name}${v('passport.number') ? `, passport ${v('passport.number')}` : ''}`) : ''}<table class="days"><tr><th></th><th>Document</th><th>File</th></tr>${[{ label: 'Cover letter', name: '' }, { label: 'Travel itinerary', name: '' }, ...files].map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.label)}</td><td>${esc(x.name)}</td></tr>`).join('')}</table>`
  }
  return { title, html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4;margin:24mm 22mm}body{font:11.5pt/1.55 "Liberation Serif",Georgia,serif;color:#111;margin:0}.who{margin-bottom:9mm}h1{font-size:18pt;margin:0 0 6mm;font-weight:600}p{margin:0 0 4mm}.sign{height:18mm}table{border-collapse:collapse;width:100%;margin-bottom:7mm}th{text-align:left;font-weight:600;vertical-align:top}.facts th{width:34mm;padding:1mm 0}.facts td{padding:1mm 0}.days th,.days td{border-bottom:.3mm solid #bbb;padding:2mm 3mm 2mm 0;vertical-align:top}.days td:first-child{white-space:nowrap;width:26mm}tr{break-inside:avoid}</style><body>${body}</body></html>` }
}
