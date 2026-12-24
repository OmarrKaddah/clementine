import { addMonths, daysBetween } from './dates.ts'
import { DOC_LABEL, type DocType } from './documents.ts'
import { conflicts, FACT_BY_KEY, withDerived, type Fact, type FactSheet } from './facts.ts'
import type { Pack, Rule } from './packs.ts'
import { display } from './resolve.ts'
import { norm } from './text.ts'

export interface Finding { id: string; level: 'blocker' | 'warning' | 'pass' | 'waiting'; title: string; detail: string; keys: string[]; source?: string }
export interface AuditDoc { id: string; name: string; type: DocType; image?: { width: number; height: number } }

/** "€30,000", "EUR 30.000", "50 000 EUR" */
export function parseMoney(s: string): { amount: number; currency: string | null } | null {
  const m = s.replace(/\u00a0/g, ' ').match(/\d{1,3}(?:[ ,.]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/)
  if (!m) return null
  const cents = m[0].match(/[.,](\d{1,2})$/)
  const amount = +(cents ? m[0].slice(0, -cents[0].length) : m[0]).replace(/\D/g, '') + (cents ? +cents[1] / 10 ** cents[1].length : 0)
  const currency = /€|\beur/i.test(s) ? 'EUR' : /£|\bgbp/i.test(s) ? 'GBP' : /\begp|\ble\b/i.test(s) ? 'EGP' : /\$|\busd/i.test(s) ? 'USD' : (s.match(/\b[A-Z]{3}\b/)?.[0] ?? null)
  return { amount, currency }
}
const human = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(iso))

/** Same person if every word of the shorter name appears in the longer. Middle names are often dropped on bookings. */
export function sameName(a: string, b: string): boolean {
  const x = norm(a).split(' ').filter((t) => !/^(mr|mrs|ms|dr)$/.test(t)), y = norm(b).split(' ').filter((t) => !/^(mr|mrs|ms|dr)$/.test(t))
  const [s, l] = x.length <= y.length ? [x, y] : [y, x]
  return s.length >= 2 && s.every((t) => l.includes(t))
}

export function audit(pack: Pack, sheet: FactSheet, docs: AuditDoc[], today = new Date().toISOString().slice(0, 10)): Finding[] {
  const f = withDerived(sheet), out: Finding[] = []
  const v = (k: string) => (f[k] ? String(f[k].value) : null)
  const push = (level: Finding['level'], id: string, title: string, detail: string, keys: string[] = [], source?: string) => out.push({ id, level, title, detail, keys, ...(source ? { source } : {}) })

  for (const d of pack.documents) {
    const have = docs.some((x) => x.type === d.type || (d.type === 'hotel' && x.type === 'invitation'))
    if (!have) push(d.level === 'required' ? 'blocker' : 'warning', `doc-${d.type}`, `${DOC_LABEL[d.type]} missing`, d.why)
  }
  for (const c of conflicts(sheet)) {
    const label = FACT_BY_KEY.get(c.key)!.label
    push('blocker', `conflict-${c.key}`, `Your documents disagree on ${label.toLowerCase()}`, c.options.map((o) => `${o.source.kind === 'document' ? o.source.docName : 'You'}: ${display(o)}`).join('. ') + '. Pick the right one.', [c.key])
  }
  const run = (r: Rule) => {
    const p = (level: Finding['level'], title: string, detail: string, keys: string[]) => push(level, r.id, title, detail, keys, r.source || undefined)
    const wait = (title: string, need: string[]) => p('waiting', title, `Needs ${need.map((k) => FACT_BY_KEY.get(k)!.label.toLowerCase()).join(' and ')}.`, need)
    const missing = (...ks: string[]) => ks.filter((k) => !v(k))
    switch (r.id) {
      case 'passport-valid-after': {
        const need = missing('passport.expiryDate', 'trip.departure'); if (need.length) return wait('Passport validity', need)
        const min = addMonths(v('trip.departure')!, r.months), ok = v('passport.expiryDate')! >= min
        return p(ok ? 'pass' : 'blocker', ok ? 'Passport is valid long enough' : 'Passport expires too soon', `It must be valid until ${human(min)}${r.months ? `, ${r.months} months after you leave` : ', the day you leave'}. Yours expires on ${human(v('passport.expiryDate')!)}.${ok ? '' : ' Renew it before you apply.'}`, ['passport.expiryDate', 'trip.departure'])
      }
      case 'passport-issued-within': {
        const need = missing('passport.issueDate'); if (need.length) return wait('Passport age', need)
        const ok = addMonths(v('passport.issueDate')!, r.years * 12) >= today
        return p(ok ? 'pass' : 'blocker', ok ? 'Passport is recent enough' : 'Passport is too old', `It must have been issued within the last ${r.years} years. Yours was issued on ${human(v('passport.issueDate')!)}.`, ['passport.issueDate'])
      }
      case 'apply-window': {
        const need = missing('trip.arrival'); if (need.length) return wait('Time to apply', need)
        const days = daysBetween(today, v('trip.arrival')!), opens = addMonths(v('trip.arrival')!, -r.maxMonths)
        if (days < 0) return p('blocker', 'Arrival date has passed', `Your arrival date is ${human(v('trip.arrival')!)}.`, ['trip.arrival'])
        if (days < r.minDays) return p('blocker', 'Very little time left', `You arrive in ${days} days. Allow at least ${r.minDays} for a decision, plus the wait for an appointment.`, ['trip.arrival'])
        if (today < opens) return p('warning', 'Too early to apply', `Applications open on ${human(opens)}, ${r.maxMonths} months before you arrive.`, ['trip.arrival'])
        return p('pass', 'You are inside the application window', `You arrive in ${days} days. At least ${r.minDays} are needed.`, ['trip.arrival'])
      }
      case 'max-stay': {
        const need = missing('trip.days'); if (need.length) return wait('Length of stay', ['trip.arrival', 'trip.departure'].filter((k) => !v(k)))
        const ok = +v('trip.days')! <= r.days
        return p(ok ? 'pass' : 'blocker', ok ? 'Length of stay is allowed' : 'Stay is too long', `${v('trip.days')} days. The limit is ${r.days}.`, ['trip.arrival', 'trip.departure'])
      }
      case 'insurance-minimum': {
        if (!v('insurance.coverage')) return wait('Insurance amount', ['insurance.coverage'])
        const m = parseMoney(v('insurance.coverage')!)
        if (!m || m.currency !== r.currency) return p('warning', 'Check the insurance amount', `Your policy says ${v('insurance.coverage')}. The minimum is ${r.currency} ${r.amount.toLocaleString('en')}.`, ['insurance.coverage'])
        const ok = m.amount >= r.amount
        return p(ok ? 'pass' : 'blocker', ok ? 'Insurance covers enough' : 'Insurance cover is too low', `Your policy covers ${v('insurance.coverage')}. The minimum is ${r.currency} ${r.amount.toLocaleString('en')}.`, ['insurance.coverage'])
      }
      case 'insurance-covers-trip': {
        const need = missing('insurance.from', 'insurance.to', 'trip.arrival', 'trip.departure'); if (need.length) return wait('Insurance dates', need)
        const ok = v('insurance.from')! <= v('trip.arrival')! && v('insurance.to')! >= v('trip.departure')!
        return p(ok ? 'pass' : 'blocker', ok ? 'Insurance covers the whole trip' : 'Insurance does not cover the whole trip', `Policy: ${human(v('insurance.from')!)} to ${human(v('insurance.to')!)}. Trip: ${human(v('trip.arrival')!)} to ${human(v('trip.departure')!)}.`, ['insurance.from', 'insurance.to'])
      }
      case 'stay-covers-trip': {
        const need = missing('stay.checkIn', 'stay.checkOut', 'trip.arrival', 'trip.departure'); if (need.length) return wait('Accommodation dates', need)
        const ok = v('stay.checkIn')! <= v('trip.arrival')! && v('stay.checkOut')! >= v('trip.departure')!
        return p(ok ? 'pass' : 'warning', ok ? 'Accommodation covers every night' : 'Some nights have no accommodation', `Booked: ${human(v('stay.checkIn')!)} to ${human(v('stay.checkOut')!)}. Trip: ${human(v('trip.arrival')!)} to ${human(v('trip.departure')!)}.`, ['stay.checkIn', 'stay.checkOut'])
      }
      case 'names-match': {
        const passport = v('identity.givenNames') && v('identity.surname') ? `${v('identity.givenNames')} ${v('identity.surname')}` : null
        const others = (sheet.candidates['identity.fullName'] ?? []).filter((c): c is Fact & { source: { kind: 'document'; docName: string; docId: string; quote: string } } => c.source.kind === 'document')
        if (!passport) return wait('Names across documents', ['identity.surname'])
        if (!others.length) return
        const bad = others.filter((o) => !sameName(String(o.value), passport))
        return p(bad.length ? 'blocker' : 'pass', bad.length ? 'A name does not match your passport' : 'Names match your passport', bad.length ? bad.map((b) => `${b.source.docName} says "${b.value}". Your passport says "${passport}".`).join(' ') + ' Ask for a corrected document.' : `${others.length} ${others.length === 1 ? 'document' : 'documents'} checked against ${passport}.`, ['identity.surname', 'identity.givenNames'])
      }
      case 'photo-size': {
        const ph = docs.find((d) => d.type === 'photo'); if (!ph?.image) return
        const { width: w, height: h } = ph.image, big = w >= r.minWidth && h >= r.minHeight, shape = Math.abs(w / h - r.minWidth / r.minHeight) < 0.06
        return p(big && shape ? 'pass' : 'warning', big && shape ? 'Photo size is right' : 'Photo is the wrong size', `Yours is ${w} × ${h} pixels. 35 × 45 mm at 300 dpi is ${r.minWidth} × ${r.minHeight}.`, [])
      }
    }
  }
  pack.rules.forEach(run)
  const order = { blocker: 0, warning: 1, waiting: 2, pass: 3 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}
export const missingFacts = (pack: Pack, sheet: FactSheet) => { const f = withDerived(sheet); return pack.facts.filter((k) => !f[k]) }
