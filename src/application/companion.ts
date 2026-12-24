import type { Case, GateField } from '../domain/case.ts'
import { FACT_BY_KEY, withDerived } from '../domain/facts.ts'
import { fieldTitle, type Action, type Field } from '../domain/form.ts'
import { isDeclaration } from '../domain/lexicon.ts'
import { display, pageDateFormat, pickOption, resolve, sameAnswer } from '../domain/resolve.ts'
import { norm } from '../domain/text.ts'
import { mapPage, signature } from './mapping.ts'
import type { Deps } from './ports.ts'

export interface PagePlan { /** Dropdowns to open first. The page's own options are then matched here. */ combos: { /** The same field across redraws. */ at: string; id: number; want: string; key: string | null; question: string; from: string }[]; acts: { at: string; id: number; action: Action; question: string; typed: string; from: string }[]; ask: GateField[]; yours: string[] }
/**
 * Decides one page the applicant has open in their own browser. It returns what to type and nothing else:
 * pressing buttons, ticking declarations, passwords, person checks and payment stay with the person at the keyboard.
 */
export async function planPage(c: Case, url: string, fields: Field[], captchaField: number, deps: Deps): Promise<PagePlan> {
  const host = new URL(url).host, { maps, disputed } = await mapPage(host, fields, deps, new AbortController().signal), facts = withDerived(c.sheet), out: PagePlan = { combos: [], acts: [], ask: [], yours: [] }
  const dates = pageDateFormat(fields), seen = new Map<string, number>(), m0 = (f: Field) => { const k = signature(f), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n }
  for (const f of fields) {
    const at = `${signature(f)}|${m0(f)}`, title = fieldTitle(f), m = maps.get(f.id), custom = c.sheet.custom[customKey(f)]
    if (f.id === captchaField) { out.yours.push(title || 'Person check'); continue }
    if (isDeclaration(f)) { out.yours.push(title); continue }
    if (f.kind === 'file') { out.yours.push(`Upload: ${title}`); continue }
    const fact = m?.key && !disputed.has(f.id) ? facts[m.key] : undefined
    if (f.kind === 'combobox' && !f.options.length && (fact || custom)) {
      const want = fact ? display(fact) : custom!.value; if (!norm(f.value).includes(norm(want))) out.combos.push({ at, id: f.id, want, key: fact ? fact.key : null, question: title, from: fact ? 'Your file' : 'Your answer' }); continue
    }
    if (!fact && custom) { const i = f.options.findIndex((o) => norm(o.label) === norm(custom.value)); if (f.options.length ? i >= 0 : f.kind !== 'checkbox') out.acts.push({ at, id: f.id, action: f.options.length ? { type: 'option', index: i } : { type: 'text', value: custom.value }, question: title, typed: custom.value, from: 'Your answer' }); continue }
    const r = fact && resolve(f, fact, m!.part, dates)
    if (r?.ok) { if (f.invalid && sameAnswer(f.value, r.typed)) { out.ask.push({ id: String(f.id), title, section: f.sections[0] ?? '', key: m!.key, input: f.options.length ? 'choice' : 'text', options: f.options.map((o) => o.label), required: f.required, value: r.typed, error: f.invalid }); continue } if (!sameAnswer(f.value, r.typed)) out.acts.push({ at, id: f.id, action: r.action, question: title, typed: r.typed, from: fact!.source.kind === 'document' ? fact!.source.docName : 'Your file' }); continue }
    if (!f.required || f.value) continue
    const def = m?.key && !fact && !disputed.has(f.id) ? FACT_BY_KEY.get(m.key) : undefined, options = f.options.map((o) => o.label).filter((x) => norm(x) && !/^(please|select|choose|bitte)/i.test(x))
    out.ask.push({ id: String(f.id), title: def?.question ?? title, section: f.sections[0] ?? '', key: def?.key ?? null, input: options.length || def?.type === 'bool' ? 'choice' : def?.type === 'date' || f.kind === 'date' ? 'date' : 'text', options: options.length ? options : def?.type === 'bool' ? ['Yes', 'No'] : [], required: true, ...(r && !r.ok ? { error: r.reason === 'no-option' ? `The form has no option for "${r.detail}"` : r.detail } : {}) })
  }
  return out
}
export function pickFor(c: Case, key: string | null, want: string, labels: string[]): number {
  const fact = key ? withDerived(c.sheet)[key] : undefined, opts = labels.slice(0, 600).map((l) => ({ label: String(l), value: String(l) }))
  return fact ? pickOption(FACT_BY_KEY.get(fact.key), fact.value, opts) : opts.findIndex((o) => norm(o.label) === norm(want))
}
export const customKey = (f: Field) => norm(`${f.sections[0] ?? ''} ${fieldTitle(f)}`)
