import { parseDate } from './dates.ts'
import { FACT_BY_KEY, type Fact } from './facts.ts'
import { mapField } from './lexicon.ts'
import { parseMrz, twins } from './mrz.ts'
import { readPaperwork } from './paperwork.ts'
import { normaliseValue } from './resolve.ts'
import { norm } from './text.ts'

export type DocType = 'passport' | 'photo' | 'bank' | 'employment' | 'hotel' | 'flight' | 'insurance' | 'invitation' | 'other'
export const DOC_LABEL: Record<DocType, string> = { passport: 'Passport', photo: 'Photo', bank: 'Bank statement', employment: 'Employment letter', hotel: 'Hotel booking', flight: 'Flight booking', insurance: 'Travel insurance', invitation: 'Invitation letter', other: 'Other document' }

/** What each kind of document is allowed to tell us. A hotel booking has no say over a passport number. */
export const DOC_FACTS: Record<DocType, RegExp> = {
  passport: /^(identity|passport)\./, photo: /^$/, bank: /^(funding\.(balance|statementDate)|identity\.fullName)$/, employment: /^(work\.|identity\.fullName)/,
  hotel: /^(stay\.|identity\.fullName)/, flight: /^(trip\.(arrival|departure)|identity\.fullName)$/, insurance: /^(insurance\.|identity\.fullName)/, invitation: /^stay\./, other: /^$/,
}
const SECTION: Record<DocType, string> = { passport: 'Passport', photo: '', bank: 'Bank statement', employment: 'Employer', hotel: 'Hotel accommodation', flight: 'Flight', insurance: 'Insurance policy', invitation: 'Accommodation', other: '' }

/** For each kind: one thing it must mention, then supporting signs. */
const SIGNS: [DocType, RegExp, RegExp[]][] = [
  ['insurance', /insur|assurance/, [/policy|contract/, /medical|hospital/, /repatriation|remains/, /insured|holder/, /cover/, /schengen/]],
  ['hotel', /hotel|hostel|accommodation|property|apartment|nights?\b|check in|your stay|guest/, [/check in|arriv|stay/, /check out|departure|leaving|nights/, /guest|room/, /booking|reservation|voucher|confirm/, /breakfast|twin|double|single/]],
  ['flight', /flight|airline|airways|e ticket|electronic ticket|boarding/, [/flight/, /passenger/, /depart|outbound/, /arriv|return|inbound/, /pnr|booking (reference|code)|ticket|itinerary/, /baggage|class|terminal/]],
  ['bank', /balance|bank|account/, [/bank/, /statement|summary|certif|confirm/, /balance/, /debit|credit|transactions?|money (in|out)/, /iban|account number|(current|savings) account|account holder/]],
  ['employment', /employ|salary|works (at|for)/, [/employ|works (at|for)/, /salary|earns|allowance/, /position|job title|designation|post of|department/, /to whom it may concern|\bhr\b|human resources|(certify|confirm) that/, /leave|joined|since|hired/]],
  ['invitation', /invit/, [/host/, /to stay (with|at)|accommodat/, /relationship|friend|family|visit/]],
]
export function classify(text: string, image?: { width: number; height: number }): DocType {
  if (parseMrz(text)) return 'passport'
  if ((text.match(/[\u0621-\u064A]/g) ?? []).length > 20) {
    const ar = ([['insurance', /تأمين|وثيقة التامين/], ['bank', /كشف حساب|شهادة بنكية|رصيد|البنك|بنك/], ['employment', /شهادة عمل|خطاب عمل|يعمل لدينا|تعمل لدينا|جهة العمل|مفردات (ال)?مرتب|الموارد البشرية/], ['hotel', /حجز (فندق|إقامة)|فندق/], ['flight', /رحلة|تذكرة|طيران/], ['invitation', /دعوة|استضافة/]] as [DocType, RegExp][]).find(([, r]) => r.test(text))
    if (ar) return ar[0]
  }
  const n = norm(text)
  const ranked = SIGNS.filter(([, core]) => core.test(n)).map(([t, , rs]) => { const h = rs.filter((r) => r.test(n)).length; return { t, h, share: h / rs.length } }).sort((a, b) => b.share - a.share || b.h - a.h)
  if (ranked[0] && ranked[0].h >= 2) return ranked[0].t
  if (/passport/.test(n) && /(nationality|date of birth)/.test(n)) return 'passport'
  return image && n.length < 40 ? 'photo' : 'other'
}

export interface Extraction { facts: Fact[]; notes: string[] }
const FIELD = { id: 0, kind: 'text' as const, group: '', hint: '', name: '', autocomplete: '', options: [], required: false, value: '', maxLength: 0, invalid: '' }

/** Reads facts without a model: check digits for the MRZ, then "Label: value" pairs through the same lexicon that reads forms. */
export function extract(text: string, type: DocType, doc: { id: string; name: string }, now = new Date()): Extraction {
  const at = now.toISOString(), facts: Fact[] = [], notes: string[] = []
  const disputed = new Set<string>()
  const printed = new Set(text.split(/\r?\n/).filter((l) => !l.includes('<') && !/^[A-Z0-9]{25,}$/.test(l.trim())).flatMap((l) => norm(l).split(' ')))
  const add = (key: string, raw: string, quote: string, check?: string) => {
    if (!DOC_FACTS[type].test(key)) return
    const v = normaliseValue(key, raw, parseDate)
    if (!v) return
    const had = facts.find((f) => f.key === key)
    if (had) {
      // The passport prints most values twice, once for people and once for machines. Agreement is proof; disagreement is worth a look.
      if (type === 'passport' && had.source.kind === 'document' && quote.trim() !== had.source.quote) {
        const a = norm(String(had.value)), b = norm(String(v.value))
        // OCR can run a value into the label printed beside it, so a matching start is a match.
        if (a === b || b.startsWith(a + ' ')) { if (had.status === 'read' && !disputed.has(key)) { had.status = 'verified'; had.source.check = 'Printed twice on the page and both match' } }
        else if (had.status === 'read') {
          // Only one of the two readings of a name can have all its words on the printed page.
          const seen = (s: string) => s.split(' ').every((w) => printed.has(w))
          if (/surname|givenNames/.test(key) && !seen(a) && seen(b)) { had.value = v.value; had.source.quote = quote.trim().slice(0, 160) }
          notes.push(`${FACT_BY_KEY.get(key)!.label} reads "${a.toUpperCase()}" in one place and "${v.value}" in another. Check it.`) }
      }
      return
    }
    if (v.ambiguous) notes.push(`"${quote}" could be read as day/month or month/day. Read as day/month. Check it.`)
    facts.push({ key, value: v.value, at, status: check ? 'verified' : 'read', source: { kind: 'document', docId: doc.id, docName: doc.name, quote: quote.trim().slice(0, 160), ...(check ? { check } : {}) } })
  }
  // When letters went missing from the names line, the names printed for people are the better witness.
  const m = type === 'passport' ? parseMrz(text, now) : null, names = () => { add('identity.surname', m!.surname, m!.lines[0]); add('identity.givenNames', m!.givenNames, m!.lines[0]) }
  if (type === 'passport') {
    if (m) {
      // A misread passes its check digit one time in ten, and the overall digit repeats the same sum for the number.
      // So proof needs a second witness: the same value in the part of the page printed for people.
      const visual = text.split(/\r?\n/).filter((l) => !l.includes('<') && !/[A-Z0-9]{25,}/.test(l.replace(/\s/g, ''))).join('\n'), squashed = visual.toUpperCase().replace(/[^A-Z0-9]/g, '')
      const dates = new Set((visual.match(/\d{1,2}[ ./-]{1,2}(?:[A-Za-z]{3,9}|\d{1,2})(?: ?\/ ?[A-Za-z]{3,9})?[ ./-]{1,2}(?:\d{4}|\d{2})\b/g) ?? []).map((d) => parseDate(d.replace(/ ?\/ ?[A-Za-z]{3,9}/, ''))?.iso))
      const proved = (ok: boolean, value: string) => (ok && (dates.has(value) || (value.length > 5 && squashed.includes(value))) ? 'Check digit matches, and the page prints the same' : undefined)
      // Some look-alikes share a check digit: G counts 16 and 6 counts 6, so no arithmetic separates them. The printed number does.
      let number = m.number, sure = true
      if (m.checks.number && !squashed.includes(number)) {
        const twin = twins(number).find((t) => squashed.includes(t))
        // A letter in the middle of a run of digits is a misread digit. Anything less clear stays open for the applicant to check.
        if (twin) { sure = [...twin].every((c, i) => c === number[i] || (/\d/.test(c) && /\d{3}/.test(twin.slice(Math.max(0, i - 3), i)))); number = twin; if (!sure) disputed.add('passport.number'); if (!sure) notes.push(`Passport number reads "${m.number}" in one place and "${twin}" in another. Check it.`) }
      }
      add('passport.number', number, m.lines[1], sure ? proved(m.checks.number, number) : undefined)
      add('identity.dateOfBirth', m.dateOfBirth, m.lines[1], proved(m.checks.dateOfBirth, m.dateOfBirth))
      add('passport.expiryDate', m.expiryDate, m.lines[1], proved(m.checks.expiryDate, m.expiryDate))
      // ICAO check digits do not cover names, sex or country, so these stay "read" until confirmed.
      if (m.wholeNames) names()
      add('identity.sex', m.sex, m.lines[1]); add('identity.nationality', m.nationality, m.lines[1]); add('passport.issuingCountry', m.issuingCountry, m.lines[0])
      if (!m.valid) notes.push('A check digit in the machine readable lines does not match. The scan was misread or is unclear. Check every passport value, or upload a sharper scan.')
    } else notes.push('The machine readable lines at the bottom of the passport page could not be read. Upload a flat, glare-free scan of the full data page.')
  }
  const lines = text.split(/\r?\n/).flatMap((l) => l.split(/(?<=\S)\s+(?=[A-Z][a-z]+(?: [a-z]+){0,3}\.?:\s)/)).map((l) => l.trim()).filter((l) => l && !l.includes('<<'))
  if (type !== 'passport') for (const f of readPaperwork(text, type)) add(f.key, f.value, f.quote)
  const isLabel = (s: string) => { const m = mapField({ ...FIELD, label: s, sections: [SECTION[type]] }); return !!m.key && m.confidence >= 0.97 }
  const offer = (label: string, value: string, quote: string, floor = 0) => {
    if (value.includes('\t')) value = value.split('\t').sort((a, b) => b.length - a.length)[0]
    if (isLabel(value)) return
    // On a booking or a letter, a bare "Name" is the traveller, not the hotel or the company.
    if (type !== 'passport' && /^(full |first |last )?name$/.test(norm(label))) return
    const m = mapField({ ...FIELD, label: label.replace(/\s*\/.*$/, ''), sections: [SECTION[type]] })
    if (m.key && m.confidence >= floor) add(m.key, value, quote)
  }
  for (const line of lines) {
    const parts = line.split('\t').map((s) => s.trim()).filter(Boolean)
    let paired = false
    for (const p of parts) { const m = p.match(/^([^:]{2,60}):\s*(.+)$/); if (m) { offer(m[1], m[2], p); paired = true } }
    // "Surname:" in one column and its value in the next.
    parts.forEach((p, k) => { if (/^[^:]{2,60}:$/.test(p) && parts[k + 1] && !parts[k + 1].endsWith(':')) { offer(p.slice(0, -1), parts[k + 1], `${p} ${parts[k + 1]}`); paired = true } })
    if (!paired && parts.length === 2) offer(parts[0].replace(/:$/, ''), parts[1], line)
  }
  // Label printed above its value, as on passports. Only when the line is exactly a known label, or a heading would swallow the next line.
  lines.forEach((line, i) => { if (line.length < 45 && !line.includes('\t') && !/:\s*\S/.test(line) && lines[i + 1] && !lines[i + 1].includes(':')) offer(line.replace(/:$/, ''), lines[i + 1], `${line} ${lines[i + 1]}`, 0.97) })
  // The same, in columns: a row of labels over a row of values.
  lines.forEach((line, i) => { const a = line.split('\t'), b = lines[i + 1]?.split('\t') ?? []; if (a.length > 1 && a.length === b.length && !line.includes(':')) a.forEach((l, k) => offer(l.trim(), b[k].trim(), `${l.trim()} ${b[k].trim()}`, 0.97)) })
  if (m && !m.wholeNames) names()
  if (type === 'hotel' && facts.length) add('stay.kind', 'hotel', 'Hotel booking')
  return { facts, notes }
}

/** Keeps a model's answer only if its quote is really in the document and really contains the value. */
export function ground(items: { key: string; value: string; quote: string }[], text: string, type: DocType, doc: { id: string; name: string }, now = new Date()): { facts: Fact[]; dropped: number } {
  const hay = norm(text), facts: Fact[] = []
  let dropped = 0
  for (const it of items) {
    const q = norm(it.quote ?? ''), v = normaliseValue(it.key, it.value, parseDate)
    const inQuote = v && (() => {
      if (typeof v.value === 'string' && /^\d{4}-\d\d-\d\d$/.test(v.value)) return parseDate(it.quote)?.iso === v.value
      if (q.includes(norm(String(it.value)))) return true
      return it.quote.split(/[:\t,]/).some((p) => normaliseValue(it.key, p, parseDate)?.value === v.value)
    })()
    if (!v || !q || !hay.includes(q) || !inQuote || !DOC_FACTS[type].test(it.key)) { dropped++; continue }
    facts.push({ key: it.key, value: v.value, at: now.toISOString(), status: 'read', source: { kind: 'document', docId: doc.id, docName: doc.name, quote: it.quote.slice(0, 160) } })
  }
  return { facts, dropped }
}
