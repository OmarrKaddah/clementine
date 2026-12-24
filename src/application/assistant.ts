import type { Case, Gate } from '../domain/case.ts'
import { audit, missingFacts, type Finding } from '../domain/audit.ts'
import { FACTS, FACT_BY_KEY, withDerived } from '../domain/facts.ts'
import { mapField } from '../domain/lexicon.ts'
import { display, normaliseValue } from '../domain/resolve.ts'
import { parseDate } from '../domain/dates.ts'
import type { Pack } from '../domain/packs.ts'
import type { Llm } from '../infrastructure/llm.ts'

export interface Reply { text: string; set: { key: string; value: string | boolean | number }[]; command?: 'run' | 'stop' }
const today = () => new Date().toISOString().slice(0, 10)

const summary = (pack: Pack, c: Case): { bad: Finding[]; missing: string[] } => ({ bad: audit(pack, c.sheet, c.docs).filter((x) => x.level === 'blocker' || x.level === 'warning'), missing: missingFacts(pack, c.sheet) })

/** Works with no model at all: understands "my phone is …", "start", "what is missing". */
export function plain(text: string, pack: Pack, c: Case): Reply {
  const t = text.trim()
  if (/^(start|go|run|fill|apply|begin)\b/i.test(t)) return { text: 'Opening the portal.', set: [], command: 'run' }
  if (/^(stop|cancel|halt)\b/i.test(t)) return { text: 'Stopped.', set: [], command: 'stop' }
  const m = t.match(/^(?:my |the |change (?:my |the )?|set (?:my |the )?)?(.{3,50}?)(?:\s+(?:is|to|=)\s+|:\s*)(.+)$/i)
  if (m) {
    const f = mapField({ id: 0, kind: 'text', label: m[1], group: '', sections: [], hint: '', name: '', autocomplete: '', options: [], required: false, value: '', maxLength: 0, invalid: '' })
    const v = f.key ? normaliseValue(f.key, m[2].replace(/[.!]$/, ''), parseDate) : null
    if (f.key && v) return { text: `${FACT_BY_KEY.get(f.key)!.label} set to ${display({ key: f.key, value: v.value })}.`, set: [{ key: f.key, value: v.value }] }
    if (f.key) return { text: `"${m[2]}" does not look like a valid ${FACT_BY_KEY.get(f.key)!.label.toLowerCase()}.`, set: [] }
  }
  if (/\b(missing|need|left|next|ready|status|what)\b/i.test(t)) {
    const s = summary(pack, c)
    const parts = [s.bad.length ? `To fix: ${s.bad.map((b) => b.title.toLowerCase()).join(', ')}.` : 'All checks pass so far.', s.missing.length ? `Still to answer: ${s.missing.slice(0, 6).map((k) => FACT_BY_KEY.get(k)!.label.toLowerCase()).join(', ')}${s.missing.length > 6 ? ` and ${s.missing.length - 6} more` : ''}.` : 'Every detail this visa usually asks for is in your file.']
    return { text: parts.join(' '), set: [] }
  }
  return { text: 'Without a model connected I understand details ("my phone is +44 20 7946 0000"), "what is missing", "start" and "stop". Connect a model in Settings to ask anything.', set: [] }
}

const SYSTEM = `You help one person prepare their own tourist visa application inside an app called Clementine.
Answer from CONTEXT only. If it is not there, say so and name the official page in CONTEXT where they can check. You are not a lawyer, and nobody can promise approval.
If the person states a detail about themselves, return it in "set" with the matching fact key and copy their value exactly. Never set something they did not say.
Never suggest hiding, inventing or bending a fact. If they ask for that, say plainly that it can lead to refusal and a ban.
Set "command" to "run" only if they ask to start or fill the form, "stop" only if they ask to stop, otherwise null.
Write one to three short sentences in the person's own language.`
export async function converse(text: string, pack: Pack, c: Case, gates: Gate[], llm: Llm | null): Promise<Reply> {
  if (!llm) return plain(text, pack, c)
  const facts = withDerived(c.sheet), s = summary(pack, c)
  const context = { today: today(), visa: pack.name, about: pack.summary, fee: pack.fee, officialPages: pack.portals, checkedOn: pack.checkedOn, documentsWanted: pack.documents, documentsUploaded: c.docs.map((d) => ({ name: d.name, type: d.type })), toFix: s.bad.map((b) => `${b.title}. ${b.detail}`), stillMissing: s.missing.map((k) => FACT_BY_KEY.get(k)!.label), known: Object.fromEntries(Object.values(facts).map((f) => [FACT_BY_KEY.get(f.key)!.label, display(f)])), waitingFor: gates.map((g) => g.title), appointments: c.watch?.message }
  const schema = { type: 'object', additionalProperties: false, required: ['text', 'set', 'command'], properties: { text: { type: 'string' }, set: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string', enum: FACTS.map((f) => f.key) }, value: { type: 'string' } } } }, command: { anyOf: [{ type: 'string', enum: ['run', 'stop'] }, { type: 'null' }] } } }
  const history = c.notes.slice(-8).map((n) => `${n.who === 'you' ? 'Person' : 'Clementine'}: ${n.text}`).join('\n')
  const r = await llm.json<{ text: string; set: { key: string; value: string }[]; command: 'run' | 'stop' | null }>(SYSTEM, `CONTEXT\n${JSON.stringify(context)}\n\nCONVERSATION\n${history}\nPerson: ${text}`, schema, { maxTokens: 700 })
  const said = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const set: Reply['set'] = []
  for (const x of r.set ?? []) {
    const v = normaliseValue(x.key, x.value, parseDate), def = FACT_BY_KEY.get(x.key)
    // A model may only pass on what the person actually typed.
    if (v && def && (['date', 'enum', 'bool', 'country'].includes(def.type) || said.includes(String(x.value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')))) set.push({ key: x.key, value: v.value })
  }
  return { text: String(r.text ?? ''), set, ...(r.command ? { command: r.command } : {}) }
}
