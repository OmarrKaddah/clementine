import { FACTS, type FactDef, type Subject } from './facts.ts'
import type { DatePart, Field, Mapping } from './form.ts'
import { bare, content, norm, similarity } from './text.ts'
import { monthNumber } from './dates.ts'
import { isCountryWord } from './countries.ts'

/** Below this the lexicon declines, and the field goes to the model or to the applicant. */
export const ACCEPT = 0.72

type Context = Subject | 'birth' | 'other-document' | 'none'
const FOREIGN: Context[] = ['family', 'other-person', 'other-document']
/** Words that turn a label into a different question. "Secondary phone number" is not "Phone number". */
const QUALIFIERS = /\b(other|another|secondary|second|recent|alternative|alternate|additional|further|native|book|previous|former|old|business|home phone|autre|andere|weitere|spend each month|each month|if different)\b/
const CONTEXTS: [Context, RegExp][] = [
  ['family', /\b(padre|madre|pai|mae|anne|baba)\b|\b(fathers?|mothers?|parents?)\b(?! authority)|\bvater|\bmutter|\bpere\b|\bmere\b/],
  ['other-person', /guardian|parental|spouse|\bpartners?\b|guarantor|\breferences?\b(?! number)|recipient|members of|inviting|inviter|invit|sponsor s |sponsor (name|details|address)|emergency|family member|companion|representative|on behalf|travell?ing with|contact person|point of contact|elterliche|vormund|ehegatte|ehepartner|einladend|gastgeber|conjoint|garant|tuteur|personne qui invite|preparer|\bagents?\b|assist|advis|friends?\b(?! or)|relatives?\b|\bchild(ren)?\b|\bperson (who|filling|completing|stated)|companions?|cardholder|(family|the) member (who|that)|patria potestad|tutore?\b|tutela|genitorial|autoridade parental|familiare|miembro de su familia|membro da familia|que invita|que convida|che invit|che compila|que esta a preencher|ebeveyn|\bveli|aile uyeleri|local contact/],
  ['other-document', /^(another|other|additional|previous|former) |national identity (document|card)|identity card|entry permit|residence permit|previous (visa|passport)|last visa|lost|other passport|einreiseerlaubnis|autorisation d entree|vehicle|minor|autorizzazione di ingresso|permiso de (entrada|residencia)|autorizacao de entrada|(credit|debit) card|licen[cs]e/],
  ['insurance', /insurance|\binsurer|\bpolicy\b|versicherung|assurance/],
  ['work', /employers?|datore|isveren|empleador|empregador|occupation|employment|\bwork\b|\bjob\b|school|educational|salary|payslip|beruf|arbeitgeber|emploi|employeur|profession/],
  ['stay', /accommodation|hotel|where (you|will you).*stay|staying|\blodging|address (in|during)|booking confirmation|reservation|unterkunft|hebergement|\bproperty\b/],
  ['passport', /passport|travel document|identification papers|reisedokument|reisepass|pasaporte|passaporto|passaporte|documento d[ei] via(je|ggio)|documento de viagem|seyahat belgesi|pasaport|ausweis|passeport|document de voyage|^documents?$|^unterlagen$/],
  ['funding', /financ|cost|\bfund|means of|who pays|kosten|moyens|bank|statement/],
  ['history', /history|previously |background|security|fingerprint|biometric|criminal/],
  ['trip', /travel|trip|journey|visit|itinerary|flight|reise|voyage/],
  ['birth', /birth|geburt|naissance|nacimiento|nascita|nascimento|dogum/],
  ['applicant', /personal|applicant|contact|home|identity|about you|your details|antragsteller|kontakt|person|demandeur|coordonnees/],
]
const OWN = /^(applicant|passport|holder|traveller|traveler|visitor|employer|company|insurer|hotel|bank|today|master|bachelor|driver|state|member)$/
function owner(s: string): Context | null {
  for (const m of s.matchAll(/\b([A-Za-z]+)['’]s\b/g)) { const w = m[1].toLowerCase(); if (!OWN.test(w)) return /^(father|mother|parent)$/.test(w) ? 'family' : 'other-person' }
  return null
}
/** "Contact number in Korea" is where the trip goes, not where the applicant lives. */
const atDestination = (n: string) => { const m = n.match(/\b(?:address|phone|telephone|contact number|city)\b.* in (?:the )?((?:u s|u k|\w+)(?: \w+)?)/); return !!m && (/^u [sk]\b/.test(m[1]) || isCountryWord(m[1]) || isCountryWord(m[1].split(' ')[0])) }
const contextOf = (s: string): Context => { const n = norm(s); if (atDestination(n)) return 'stay'; return n ? (CONTEXTS.find(([, r]) => r.test(n))?.[0] ?? 'none') : 'none' }

/** Nearest wins: the label names its own subject, or its group does, or the closest heading that names one. */
export function subjectOf(f: Pick<Field, 'label' | 'group' | 'sections'>): Context {
  // "Partner's date of birth", "Child's passport details": a possessive names its owner outright.
  for (const s of [f.label, f.group, f.sections[0] ?? '']) { const o = owner(s); if (o) return o }
  // Fields that hang off a yes/no question ("Do you hold any other passport?") are about the exception, not the applicant's main details.
  if (/\?\s*\*?$/.test(f.sections[0] ?? '') && !/^(who|what|where|which)\b/i.test(f.sections[0])) return 'other-document'
  const heads = f.sections.map((s) => contextOf(s))
  const near = heads.find((c) => c !== 'none') ?? 'none'
  const own = [f.label, f.group].map((s) => contextOf(bare(s))).find((c) => c !== 'none') ?? 'none'
  // Being inside somebody else's section outranks anything the label seems to say.
  if (FOREIGN.includes(near) && own !== 'family') return near
  return own !== 'none' && own !== 'birth' ? own : near !== 'none' ? near : own
}

export function datePart(f: Field): DatePart | null {
  if (f.kind === 'choice' || f.kind === 'checkbox' || f.kind === 'date') return null
  const l = norm(f.label.replace(/\(.*?\)/g, '') || f.hint)
  if (/^(day|dd|d|tt|tag|jour|jj)$/.test(l)) return 'day'
  if (/^(month|mm|mmm|m|monat|mois)$/.test(l)) return 'month'
  if (/^(year|yyyy|y|jjjj|jahr|annee|aaaa)$/.test(l)) return 'year'
  const o = f.options.map((x) => x.label.trim()).filter((x) => /\w/.test(x))
  if (o.length >= 28 && o.filter((x) => /^\d{1,2}$/.test(x) && +x >= 1 && +x <= 31).length >= 28) return 'day'
  if (o.length >= 12 && o.length <= 13 && o.filter((x) => monthNumber(x) || /^\d{1,2}$/.test(x)).length >= 12) return 'month'
  if (o.length >= 5 && o.filter((x) => /^(19|20)\d\d$/.test(x)).length >= o.length - 1) return 'year'
  return null
}

const AUTOCOMPLETE: Record<string, string> = {
  'family-name': 'identity.surname', 'given-name': 'identity.givenNames', bday: 'identity.dateOfBirth', email: 'contact.email', tel: 'contact.phone', 'postal-code': 'contact.postalCode', 'address-level2': 'contact.city', 'country-name': 'contact.country', country: 'contact.country',
}

function compatible(def: FactDef, f: Field, part: DatePart | null): number {
  if (part) return def.type === 'date' ? 1 : 0
  switch (f.kind) {
    case 'file': return 0
    case 'date': return def.type === 'date' ? 1 : 0
    case 'checkbox': return def.type === 'bool' ? 1 : 0
    case 'choice': return def.type === 'bool' || def.type === 'enum' ? 1 : 0.6
    case 'select': return def.type === 'date' ? 0 : 1
    default: return def.type === 'bool' ? 0.5 : 1
  }
}

/** Too little to go on inside a longer label: "Fax number" is not "number". */
const GENERIC = new Set(['number', 'nummer', 'numero', 'name', 'nom', 'company', 'provider', 'place', 'to', 'from', 'until', 'authority', 'land', 'ort'])
/** Words that narrow a label without changing whose fact it is. Any other leftover word is a reason to ask. */
const SAFE = new Set(tokenise(`holder suburb village final current present actual intended planned expected proposed main primary principal full complete exact exactly shown printed written stated given
  passport document travel visa application applicant details detail information data number code name date address place country region state city town first last middle family only
  english latin roman letters capital characters format year month day days yyyy mm dd ddmmyyyy local currency amount per known applicable available any have has had what when where which who how will do does did
  this that these those it its with on at by from be been being was were ever before after until during purpose stay visit trip journey schengen area member line mobile cell daytime contact e g eg etc incl including hotels hotel
  actuelle actuel aktuelle derzeitige geplante voraussichtliche prevista previsto prevue prevu proprio propria si procede se for aplicavel caso facultatif obligatoire pflichtfeld campo obligatorio persons person entity paying your you their
  territory reference usuel usuels s u international area business course institute school facility organisation organization activity both used held holding issued issuing government authority`))
function tokenise(s: string) { return s.split(/\s+/).filter(Boolean) }
const HEADING = new Set(tokenise(`visa application form section part step page general details detail information data particulars personal main basic your you my our the of and for about please provide questions question address name names as shown in passport reside country status relationship marital
  demande visa schengen antrag solicitud domanda pedido formulario formulaire basvuru residential mailing phone telephone email number numbers contacting by current list previous employers include apply applying start begin welcome new online evisa electronic submit submission review complete fill enter register registration traveler travellers traveller travelers visitor tourist short stay term service official portal republic ministry foreign affairs government`))
let known: Set<string> | null = null
/** A heading made mostly of words nobody taught us might be about anything, so nothing under it is assumed to be the applicant's. */
function unfamiliar(h: string): boolean {
  known ??= new Set(FACTS.flatMap((f) => [f.label, ...f.aliases, ...(f.scoped ?? []).flatMap((s) => s.aliases)]).flatMap((a) => norm(a).split(' ')))
  const t = norm(bare(h)).split(' ').filter((x) => x.length > 2 && !/^\d/.test(x) && !isCountryWord(x))
  if (!t.length || contextOf(h) !== 'none') return false
  return t.filter((x) => !known!.has(x) && !HEADING.has(x)).length / t.length >= 0.5
}
const vocab = new Map(FACTS.map((f) => [f.key, new Set([...f.aliases, ...(f.scoped ?? []).flatMap((s) => s.aliases)].flatMap((a) => norm(a).split(' ')))]))
/** Share of trust left after counting words that nothing known about this fact explains. */
function unexplained(label: string, key: string): number {
  const a = vocab.get(key)!, rest = content(bare(label)).filter((t) => !a.has(t) && !SAFE.has(t) && !/^\d+$/.test(t) && !isCountryWord(t))
  return rest.length ? P.leftover ** rest.length : 1
}
/** Tuned by bench/tune.ts on the open label sets. */
export const P = { leftover: 0.72, unfamiliar: 0.7, accept: ACCEPT }
const qualified = (label: string, key: string) => { const q = norm(label).match(QUALIFIERS); return q && !vocab.get(key)!.has(q[0]) ? 0.6 : 1 }

const cache = new Map<string, Mapping>()
export const resetMatcher = () => cache.clear()
export function mapField(f: Field): Mapping {
  const k = JSON.stringify([f.kind, f.label, f.group, f.sections, f.hint, f.autocomplete, f.kind === 'text' ? '' : f.options.slice(0, 40).map((o) => o.label)])
  let m = cache.get(k)
  if (!m) { if (cache.size > 5000) cache.clear(); m = match(f); cache.set(k, m) }
  return m
}

function match(f: Field): Mapping {
  const part = datePart(f)
  const subject = subjectOf(f), near = contextOf(bare(f.sections[0] ?? ''))
  const label = part ? f.group || f.sections[0] || f.label : f.kind === 'choice' ? f.group || f.label : f.label || f.group || f.hint
  if (!norm(label)) return { key: null, confidence: 0, via: 'none', reason: 'no label' }
  if (f.kind === 'file') return { key: null, confidence: 0, via: 'none', reason: 'file' }

  // Labels often carry an aside: "Date of birth (dd.mm.yyyy)", "Surname (family name)". Score with and without it.
  const variants = [...new Set([label, bare(label), ...(label.match(/[([]([^)\]]+)[)\]]/)?.slice(1) ?? [])].map((v) => v.replace(/\bdd\b.*yyyy|\d\d?\/\w+/i, '').trim()).filter((v) => norm(v)))]
  const scored: { key: string; score: number }[] = []
  for (const def of FACTS) {
    const compat = compatible(def, f, part)
    if (!compat) continue
    let best = 0
    variants.forEach((v, i) => {
      const aside = i === 2 ? 0.75 : 1
      for (const a of def.aliases) {
        let s = similarity(v, a) * qualified(label, def.key) * unexplained(v, def.key)
        if (def.group === 'Contact' && ['work', 'stay', 'insurance', 'other-document'].includes(subject)) s *= 0.4
        // "Family name" under "Hotel" is the hotel's contact person.
        if (def.group === 'Identity' && ['stay', 'insurance', 'work'].includes(near) && !/applicant|traveller|guest|your/.test(norm(label))) s *= 0.4
        best = Math.max(best, s * aside)
      }
      for (const sc of def.scoped ?? []) {
        const w = sc.subject === subject ? 1.02 : sc.subject === 'applicant' && ['none', 'trip', 'passport', 'history', 'funding'].includes(subject) ? 0.94 : sc.subject === 'passport' && subject === 'none' ? 0.7 : 0
        if (w) for (const a of sc.aliases) if (!GENERIC.has(a) || content(v).join(' ') === content(a).join(' ')) best = Math.max(best, similarity(v, a) * w * aside * qualified(label, def.key) * unexplained(v, def.key))
      }
    })
    if (f.autocomplete && AUTOCOMPLETE[f.autocomplete] === def.key) best = Math.max(best, subject === 'applicant' || subject === 'none' ? 0.95 : 0)
    if (best * compat > 0.3) scored.push({ key: def.key, score: best * compat })
  }
  if (f.sections[0] && unfamiliar(f.sections[0])) for (const x of scored) if (/^(identity|contact|passport)\./.test(x.key)) x.score *= P.unfamiliar
  scored.sort((a, b) => b.score - a.score)
  const [top, second] = scored
  if (FOREIGN.includes(subject)) {
    // "Surname" under "Parental authority" is somebody else's surname. A whole-question match about the applicant still counts.
    if (!(top && top.score >= 0.97 && (contextOf(label) === subject || FACT_GROUP(top.key) === 'History' || top.key === 'stay.kind'))) return { key: null, confidence: 0, via: 'none', reason: subject }
  }
  if (!top) return { key: null, confidence: 0, via: 'none', reason: 'unknown' }
  const margin = top.score - (second?.score ?? 0)
  const confidence = Math.min(1, margin < 0.03 && top.score < 0.97 ? top.score * 0.75 : top.score)
  // "Convicted" and "arrested, charged or convicted" are different questions with different honest answers.
  // Unless the wording matches, the applicant sees the portal's own words.
  if (FACT_GROUP(top.key) === 'History' && confidence < 0.95) return { key: null, confidence, via: 'none', reason: 'wording differs' }
  if (confidence < P.accept) return { key: null, confidence, via: 'none', reason: 'unsure', ...(part ? { part } : {}) }
  return { key: top.key, confidence, via: 'lexicon', ...(part ? { part } : {}) }
}

const FACT_GROUP = (k: string) => FACTS.find((f) => f.key === k)!.group

const DECLARATION = /\b(i|we) (hereby )?(declare|certify|confirm|agree|accept|consent|understand|acknowledge|have read)|terms (and|of)|privacy (policy|notice)|true (and|,) (correct|complete)|ich (erklare|bestatige|willige)|je (declare|certifie|consens|accepte)/
/** A tick box that makes a statement in the applicant's name. Held for their signature. */
export const isDeclaration = (f: Field) => f.kind === 'checkbox' && DECLARATION.test(norm(`${f.label} ${f.group}`))
