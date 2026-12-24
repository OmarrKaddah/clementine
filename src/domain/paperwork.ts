import { addDays, parseDate } from './dates.ts'
import type { DocType } from './documents.ts'

/** Reads what a letter, a booking e-mail or a table says when it does not say it as "Label: value". Each finding keeps the words it came from. */
export interface Finding { key: string; value: string; quote: string }
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE = `(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,? +)?(?:\\d{4}-\\d\\d-\\d\\d|\\d{1,2}(?:st|nd|rd|th)?[ -]?${MONTH}[ -]?,? ?\\d{4}|${MONTH} \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2}[./]\\d{1,2}[./]\\d{4}|\\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\\d{2}\\b)`
const dateRe = () => new RegExp(DATE, 'gi')
/** "Fri, 05JUN2027" and "June 5th, 2027" become something a date reader takes. */
const plain = (d: string) => d.replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,? +/i, '').replace(/(\d)(st|nd|rd|th)\b/i, '$1').replace(/^(\d{1,2})-?([A-Za-z]{3,9})-?(\d{4})$/, '$1 $2 $3').replace(/^(\d{1,2})([A-Za-z]{3})(\d{2})$/, '$1 $2 20$3').trim()
const datesIn = (s: string) => [...s.matchAll(dateRe())].map((m) => ({ at: m.index, d: plain(m[0]), end: m.index + m[0].length }))
/** A night flight lands the day after the date printed beside it. */
const landing = (d: string, line: string) => { const iso = /\+ ?1\b|next day/i.test(line) && parseDate(d)?.iso; return iso ? addDays(iso, 1) : d }
const MONEY = '(?:(?:[A-Z]{3}|[€$£]) ?\\d[\\d,.]*\\d|\\d[\\d,.]*\\d ?(?:[A-Z]{3}\\b|[€$£]))'
const AMOUNT = `(?:${MONEY}|\\d[\\d,]*\\.\\d\\d)`
const NAME = "([A-Z][\\p{L}\\d&.'’-]*(?: (?:[A-Z][\\p{L}\\d&.'’-]*|of|the|and|du|de|del|&))*)"
const tidy = (s: string) => s.replace(/[.,;:]+$/, (m) => (/\b[A-Z]\.$/.test(s) ? '.' : '')).trim()

export function readPaperwork(text: string, type: DocType): Finding[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/ {2,}/g, ' ').trim()).filter(Boolean), prose = lines.map((l) => l.replace(/\t/g, ' ')).join(' '), out: Finding[] = []
  const put = (key: string, value: string | undefined, quote: string) => { if (value && !out.some((x) => x.key === key)) out.push({ key, value: tidy(value), quote: quote.slice(0, 160) }) }
  /** The date that belongs to a label: after it on the line, or under it in the same column. */
  const dateFor = (label: RegExp): { d: string; quote: string } | undefined => {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(label); if (!m) continue
      const after = datesIn(lines[i]).find((x) => x.at >= m.index!); if (after) return { d: after.d, quote: lines[i].slice(m.index, after.end) }
      const cells = lines[i].split('\t'), k = cells.findIndex((c) => label.test(c))
      for (let j = i + 1; j <= i + 2 && j < lines.length; j++) { const c = lines[j].split('\t'), x = c.length === cells.length ? datesIn(c[k])[0] : undefined; if (x) return { d: x.d, quote: `${cells[k]} ${c[k]}` } }
    }
  }
  const range = (label: RegExp) => { const m = prose.match(new RegExp(`(?:${label.source})[^.]{0,60}?(${DATE})(?: to | until | - | – |-)(${DATE})`, 'i')); return m && { from: plain(m[1]), to: plain(m[2]), quote: m[0] } }
  const say = (key: string, re: RegExp) => { const m = prose.match(re), v = m?.slice(1).find(Boolean); if (v) put(key, v, m![0]) }

  if (type === 'hotel') {
    const ref = lines.map((l) => l.match(/\b(?:booking|reservation|confirmation) (?:number|no|id|ref(?:erence)?|code)\.?\s*[:\t#]\s*([A-Z0-9][A-Z0-9-]{4,})\b/i)).find(Boolean); if (ref) put('stay.reference', ref[1], ref[0])
    const r = range(/from|stay|dates/); if (r) { put('stay.checkIn', r.from, r.quote); put('stay.checkOut', r.to, r.quote) }
    const a = dateFor(/\b(check[- ]?in|arriv(?:al|ing|e))\b/i), b = dateFor(/\b(check[- ]?out|departure|depart(?:ing|s)?|leaving)\b/i); if (a) put('stay.checkIn', a.d, a.quote); if (b) put('stay.checkOut', b.d, b.quote)
    say('stay.name', new RegExp(`(?:stay|reservation|booking|room) (?:at|with|in) (?:the )?${NAME}(?=,| is| has|\\.| from)`, 'u'))
    // "8 Via Garibaldi, 10122 Turin, Italy": the street, then the town.
    for (const l of lines) {
      const s = l.replace(/^[\p{L} ]*address\s*[:\t]\s*/iu, ''), m = s.match(/^(\d{1,4}[a-z]? \p{L}[\p{L}.'’ -]+|\p{L}[\p{L}.'’ -]+ \d{1,4}[a-z]?), (?:([A-Z]{0,2}-?\d[\dA-Z -]{2,8}) )?(\p{L}[\p{L}'’ -]+?)(?: ([A-Z]{1,2}\d[\dA-Z ]*))?(?:, *[\p{L}\d -]+){0,3}$/u)
      if (m && !datesIn(l).length) { put('stay.address', m[1], l); put('stay.city', m[3], l); const z = m[2] ?? m[4]; if (z) put('stay.postalCode', z.trim(), l); break }
    }
    const sign = lines.slice(0, 6).find((l) => l.length < 50 && /\b(hotel|hostel|apartments?|inn|guest ?house|pension|resort|lodge|suites|b&b|house|casa|villa)\b/i.test(l) && !/[:\t\d]|booking|confirm|reserv|voucher|your|summary/i.test(l)); if (sign) put('stay.name', sign, sign)
    const m = prose.match(new RegExp(`(?:at|to) ${NAME}, (\\d{1,4}[a-z]? [\\p{L}.'’ -]+), (\\p{L}[\\p{L}'’ -]+?),`, 'u')); if (m) { put('stay.name', m[1], m[0]); put('stay.address', m[2], m[0]); put('stay.city', m[3], m[0]) }
  }
  if (type === 'employment') {
    say('work.employer', new RegExp(`(?:employed (?:by|at|with)|works? (?:at|for|with)|employee (?:of|at)|working (?:at|for|with)) ${NAME}(?= as\\b| in the| since|,| on\\b|\\.? [A-Z]|\\.$)`, 'u'))
    say('work.occupation', new RegExp(`(?:\\bas (?:an?|our|the) |(?:position|role|capacity|post|job|title) of (?:an? )?)${NAME}(?= since| from|,|\\.| on\\b| and| at\\b| with\\b)`, 'u'))
    const p = lines.map((l) => l.match(/^(?:position held|position|job title|designation|current position)\s*[:\t]\s*(.+)$/i)).find(Boolean); if (p) put('work.occupation', p[1], p[0])
    const s = prose.match(new RegExp(`(?:since|joined[^.]{0,40}? on|joining|hired on|date of hire|start date|employment date)\\s*:?\\s*(${DATE})`, 'i')); if (s) put('work.startDate', plain(s[1]), s[0])
    const i = prose.match(new RegExp(`(?:monthly salary(?: is| of)?|salary of|salary is|earns|earning)\\s*:?\\s*(${MONEY})`)); if (i) put('work.monthlyIncome', i[1], i[0])
  }
  if (type === 'insurance') {
    const r = range(/period|valid|cover|insur|force|effective/); if (r) { put('insurance.from', r.from, r.quote); put('insurance.to', r.to, r.quote) }
    const a = dateFor(/\b(valid from|(?:trip |policy )?starts?(?: date)?|cover(?:age)? (?:starts?|from)|effective(?: from| date)?|inception)\b/i), b = dateFor(/\b(valid (?:to|until)|(?:trip |policy )?ends?(?: date)?|expiry(?: date)?|cover(?:age)? (?:ends?|to|until))\b/i); if (a) put('insurance.from', a.d, a.quote); if (b) put('insurance.to', b.d, b.quote)
    for (const l of lines) { const m = /medical|hospital/i.test(l) && l.match(new RegExp(MONEY)); if (m) { put('insurance.coverage', m[0], l); break } }
    const id = lines.map((l) => l.match(/\b(?:policy|contract|certificate)(?: (?:no|number|id|ref))?\.?\s*[:\t#]\s*([A-Z0-9][A-Z0-9 /-]{4,}\d)\b/i)).find(Boolean); if (id) put('insurance.policy', id[1], id[0])
    const c = prose.match(new RegExp(`(?:medical (?:expenses|cover|treatment)|sum insured|hospitali[sz]ation)[^.€$£]{0,70}?(${MONEY})`, 'i')); if (c) put('insurance.coverage', c[1], c[0])
    const head = lines.find((l) => !/\t|:/.test(l)); if (head && /insurance|assurance|mutual/i.test(head) && !/certificate|policy|travel medical|confirmation/i.test(head)) put('insurance.provider', head, head)
    for (let k = 0; k < lines.length - 1; k++) { const x = lines[k].split('\t'), y = lines[k + 1].split('\t'), j = x.findIndex((q) => /^policy (number|no\.?)$/i.test(q)); if (j >= 0 && x.length > 2 && x.length === y.length) put('insurance.policy', y[j], `${x[j]} ${y[j]}`) }
  }
  if (type === 'flight') {
    const a = dateFor(/^(outbound|outgoing|departing flight|going)\b/i), b = dateFor(/^(inbound|return(?:ing)?)\b/i); if (a) put('trip.arrival', a.d, a.quote); if (b) put('trip.departure', b.d, b.quote)
    // A segment table: the first leg lands you there, the last one takes you home.
    const legs = lines.filter((l) => /\b[A-Z][A-Z\d] ?\d{2,4}\b/.test(l.replace(dateRe(), '')) && datesIn(l).length && /\t/.test(l))
    if (legs.length) put('trip.arrival', landing(datesIn(legs[0]).at(-1)!.d, legs[0]), legs[0]); if (legs.length > 1) put('trip.departure', datesIn(legs.at(-1)!)[0].d, legs.at(-1)!)
  }
  if (type === 'flight' && !out.some((x) => x.key === 'trip.arrival')) {
    // No table and no headings: the first travel date and the last one. Dates of issue and birth do not count.
    const ds = lines.filter((l) => !/issue|booked|birth|expir|valid|payment|paid/i.test(l)).flatMap((l) => datesIn(l).map((x) => ({ ...x, l })))
    if (ds.length) put('trip.arrival', landing(ds[0].d, ds[0].l), ds[0].l); if (ds.length > 1 && ds.at(-1)!.d !== ds[0].d) put('trip.departure', ds.at(-1)!.d, ds.at(-1)!.l)
  }
  if (type === 'bank') {
    const r = range(/period|from|statement/); if (r) put('funding.statementDate', r.to, r.quote)
    const a = dateFor(/\b(statement date|as (?:of|at)|closing date|date of statement)\b/i); if (a) put('funding.statementDate', a.d, a.quote)
    for (const l of lines) { const m = /\b(closing|available|current|ending|final) balance|balance (on|as|at|standing)\b/i.test(l) && [...l.replace(dateRe(), ' ').matchAll(new RegExp(AMOUNT, 'g'))].at(-1); if (m) { put('funding.balance', m[0], l); break } }
    const b = prose.match(new RegExp(`(?:available|closing|current|ending) balance(?: of| is)?\\s*:?\\s*(${MONEY})`, 'i')); if (b) put('funding.balance', b[1], b[0])
  }
  return out
}
