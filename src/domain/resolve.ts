import { FACT_BY_KEY, type Fact, type FactDef } from './facts.ts'
import type { Action, DatePart, Field, FieldOption } from './form.ts'
import { detectFormat, formatDate, monthNumber } from './dates.ts'
import { countryCode, countryName } from './countries.ts'
import { norm, similarity } from './text.ts'

export type Resolution =
  | { ok: true; action: Action; typed: string; note?: string }
  | { ok: false; reason: 'no-option' | 'too-long' | 'bad-date'; detail: string }

const YES = /^(yes|ja|oui|si|sim|evet|true|y)\b/, NO = /^(no|nein|non|nao|hayir|false|n)\b/

export function pickOption(def: FactDef | undefined, value: string | boolean | number, options: FieldOption[]): number {
  const n = options.map((o) => norm(o.label))
  if (typeof value === 'boolean') return n.findIndex((x) => (value ? YES : NO).test(x))
  const v = String(value)
  if (def?.type === 'country') {
    const code = countryCode(v)
    const i = options.findIndex((o) => { const c = norm(o.label) ? countryCode(o.label.replace(/\*+/g, '')) : null; return c !== null && c === code })
    return i >= 0 ? i : options.findIndex((o) => code !== null && norm(o.value) === norm(code))
  }
  const names = [norm(v), ...(def?.values?.[v] ?? []).map(norm)]
  for (const name of names) { const i = n.indexOf(name); if (i >= 0) return i }
  let best = -1, score = 0, runnerUp = 0
  n.forEach((x, i) => { if (!x) return; const s = Math.max(...names.map((name) => similarity(x, name))); if (s > score) { runnerUp = score; score = s; best = i } else if (s > runnerUp) runnerUp = s })
  return score >= 0.7 && score - runnerUp > 0.05 ? best : -1
}

const split = (iso: string, part: DatePart) => iso.split('-')[part === 'year' ? 0 : part === 'month' ? 1 : 2]

/** Turns a fact into the exact keystrokes or option a control wants. Refuses rather than approximates. */
/** The one date order a page's other fields spell out. A field that gives none follows it. */
export function pageDateFormat(fields: Field[]): string | null { const seen = new Set(fields.map((f) => detectFormat(`${f.hint} ${f.label} ${f.group}`)).filter(Boolean)); return seen.size === 1 ? [...seen][0]! : null }
export function resolve(field: Field, fact: Fact, part?: DatePart, pageFormat?: string | null): Resolution {
  const def = FACT_BY_KEY.get(fact.key)
  const v = fact.value
  if (part) {
    const iso = String(v)
    if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return { ok: false, reason: 'bad-date', detail: iso }
    const p = split(iso, part)
    if (field.options.length) {
      const i = field.options.findIndex((o) => { const x = o.label.trim(); return part === 'month' ? (monthNumber(x) ?? (/^\d+$/.test(x) ? +x : -1)) === +p : /^\d+$/.test(x) && +x === +p })
      return i >= 0 ? { ok: true, action: { type: 'option', index: i }, typed: field.options[i].label } : { ok: false, reason: 'no-option', detail: p }
    }
    return { ok: true, action: { type: 'text', value: p }, typed: p }
  }
  if (field.kind === 'checkbox') return { ok: true, action: { type: 'check', on: v === true }, typed: v === true ? 'Ticked' : 'Not ticked' }
  if (field.options.length) {
    const i = pickOption(def, v, field.options)
    return i >= 0 ? { ok: true, action: { type: 'option', index: i }, typed: field.options[i].label } : { ok: false, reason: 'no-option', detail: display(fact) }
  }
  if (def?.type === 'date') {
    const iso = String(v)
    if (field.kind === 'date') return { ok: true, action: { type: 'text', value: iso }, typed: iso }
    const fmt = detectFormat(`${field.hint} ${field.label} ${field.group}`) ?? pageFormat
    const out = formatDate(iso, fmt ?? 'DD/MM/YYYY')
    return { ok: true, action: { type: 'text', value: out }, typed: out, ...(fmt ? {} : { note: 'The form does not say which date order it wants. Typed as day/month/year.' }) }
  }
  // Portals disagree on how a phone number is written. Each refusal moves on to the next way of writing the same number.
  if (def?.type === 'phone' && field.value) {
    const w = phoneForms(String(v)), i = w.indexOf(field.value), at = field.invalid ? Math.min(i + 1, w.length - 1) : i
    if (i >= 0) return { ok: true, action: { type: 'text', value: w[at] }, typed: w[at], ...(at ? { note: 'The form refused this number as first written, so the same number was written another way.' } : {}) }
  }
  const text = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : display(fact)
  if (field.maxLength > 0 && text.length > field.maxLength) return { ok: false, reason: 'too-long', detail: `${text.length} characters, the form allows ${field.maxLength}` }
  return { ok: true, action: { type: 'text', value: text }, typed: text }
}

/** The same phone number as written, without spaces, with 00 for the plus, and as bare digits. */
export function phoneForms(v: string): string[] { const d = v.replace(/\D/g, ''); return [...new Set(/^\s*\+/.test(v) ? [v, `+${d}`, `00${d}`, d] : [v, d])] }
/** Some portals turn what is typed into capitals. That is still the same answer. */
export const sameAnswer = (a: string, b: string) => a === b || a.toLocaleUpperCase('en') === b.toLocaleUpperCase('en')

export function display(fact: Pick<Fact, 'key' | 'value'>): string {
  const def = FACT_BY_KEY.get(fact.key), v = fact.value
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (def?.type === 'country') return countryName(String(v))
  if (def?.values?.[String(v)]) { const t = def.values[String(v)][0]; return t[0].toUpperCase() + t.slice(1) }
  return String(v)
}

/** Normalises what a person or document wrote into the stored form. Returns null if it is not a valid value. */
export function normaliseValue(key: string, raw: string | boolean | number, parseDate: (s: string) => { iso: string; ambiguous: boolean } | null): { value: string | boolean | number; ambiguous?: boolean } | null {
  const def = FACT_BY_KEY.get(key)
  if (!def) return null
  // Scans leave specks at the edges that OCR turns into punctuation.
  const s = String(raw).trim().replace(/^[^\p{L}\p{N}(+€$£]+|[^\p{L}\p{N}).€$£]+$/gu, '')
  if (!s) return null
  switch (def.type) {
    case 'bool': return typeof raw === 'boolean' ? { value: raw } : YES.test(norm(s)) ? { value: true } : NO.test(norm(s)) ? { value: false } : null
    case 'date': { const d = parseDate(s); return d ? { value: d.iso, ambiguous: d.ambiguous } : null }
    case 'country': { const c = countryCode(s); return c ? { value: c } : null }
    case 'enum': {
      if (def.values![s]) return { value: s }
      const keys = Object.keys(def.values!)
      const i = keys.findIndex((k) => def.values![k].some((x) => norm(x) === norm(s)))
      if (i >= 0) return { value: keys[i] }
      const j = keys.findIndex((k) => def.values![k].some((x) => similarity(s, x) >= 0.75))
      return j >= 0 ? { value: keys[j] } : null
    }
    case 'number': return /^\d+$/.test(s) ? { value: +s } : null
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? { value: s } : null
    case 'phone': return s.replace(/\D/g, '').length >= 6 ? { value: s } : null
    case 'money': return /\d/.test(s) ? { value: s } : null
    default: return { value: s }
  }
}
