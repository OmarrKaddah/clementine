import { homedir } from 'node:os'
import { join } from 'node:path'
import { LocalModel } from '../src/infrastructure/localmodel.ts'
import { mapPage } from '../src/application/mapping.ts'
import { DEFAULT_SETTINGS, type Deps } from '../src/application/ports.ts'
import { readWithModel } from '../src/application/reading.ts'
import { classify, extract } from '../src/domain/documents.ts'
import { norm } from '../src/domain/text.ts'
import { OpenAiCompatible } from '../src/infrastructure/llm.ts'
import { OFFICIAL, officialField } from './labels-official.ts'
import { DEV, HELD, HELD2, HELD3, toField } from './labels.ts'
import { LOCKED, OPEN } from './paperwork-new.ts'

/**
 * Ranks models on Clementine's own two jobs. Works with any OpenAI-style server.
 *   npm run bench:models -- builtin          (the free model the app downloaded)
 *   npm run bench:models -- http://localhost:11434/v1 qwen3:8b gemma3:12b
 * Set MODEL_KEY for a server that needs one. Cost = 10 per wrong answer + 1 per question, so the best model is the one with the lowest cost, not the one that answers most.
 */
const own = process.argv[2] === 'builtin' ? new LocalModel(join(homedir(), '.clementine', 'models')) : null, at = own && (await own.endpoint())
const [url, ...models] = at ? [at.baseUrl, at.model] : process.argv.slice(2); if (!url || !models.length) { console.log('npm run bench:models -- SERVER MODEL [MODEL ...]'); process.exit(1) }
const pages = [...[DEV, HELD, HELD2, HELD3].map((r) => r.map((x, i) => ({ f: toField(x, i), want: x[4] }))), ...OFFICIAL.map((s) => s.rows.map((r, i) => ({ f: { ...officialField(r), id: i }, want: r[2] })))]
async function labels(llm: OpenAiCompatible | null) {
  const t = { right: 0, wrong: 0, asked: 0, ms: [] as number[] }, store: Record<string, never> = {}
  const deps: Deps = { emit() {}, notify() {}, routes: { get: () => [], add() {}, later() {} }, llm: () => llm, settings: () => (own && llm ? { ...DEFAULT_SETTINGS, model: { preset: 'builtin', baseUrl: '', model: '' } } : DEFAULT_SETTINGS), learned: { get: () => undefined, put: () => void store } }
  for (const p of pages) for (let i = 0; i < p.length; i += 25) { const part = p.slice(i, i + 25), t0 = performance.now(), r = await mapPage('bench', part.map((x) => x.f), deps, new AbortController().signal); t.ms.push(performance.now() - t0); for (const { f, want } of part) { const k = r.disputed.has(f.id) ? undefined : r.maps.get(f.id)?.key ?? null; if (k === undefined) t.asked++; else if (k === want) t.right++; else if (k === null) t.asked++; else t.wrong++ } }
  return t
}
async function papers(llm: OpenAiCompatible | null) {
  const t = { right: 0, wrong: 0, missed: 0, failed: 0 }, now = new Date('2026-12-23')
  for (const [, text, truth] of [...OPEN, ...LOCKED]) { const kind = classify(text), facts = extract(text, kind, { id: 'x', name: 'x' }, now).facts; if (llm) try { facts.push(...(await readWithModel(llm, text, kind, { id: 'x', name: 'x' }, facts, now))) } catch { t.failed++ }
    for (const [k, w] of Object.entries(truth)) { const f = facts.find((x) => x.key === k), a = f ? String(f.value) : ''; if (!f) t.missed++; else if (/balance|coverage/.test(k) ? a.replace(/[^\d.]/g, '').replace(/\.00$/, '') === w : norm(a) === norm(w)) t.right++; else t.wrong++ } }
  return t
}
console.log('| Model | Labels right | Wrong | Asked | Cost | Paperwork right | Wrong | Missed | Unusable replies | Seconds a page |\n|---|---|---|---|---|---|---|---|---|---|')
for (const m of [null, ...models]) {
  const llm = m ? new OpenAiCompatible({ baseUrl: url, model: m, apiKey: at?.apiKey ?? process.env.MODEL_KEY }) : null
  if (llm) try { await llm.json('Reply with JSON.', 'Say ok.', { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } }) } catch (e) { console.log(`| ${m} | did not answer: ${String((e as Error).message).slice(0, 90)} |`); continue }
  const l = await labels(llm), p = await papers(llm); l.ms.sort((a, b) => a - b)
  console.log(`| ${m ?? 'No model'} | ${l.right} | ${l.wrong} | ${l.asked} | ${10 * l.wrong + l.asked} | ${p.right} | ${p.wrong} | ${p.missed} | ${p.failed} | ${(l.ms[l.ms.length >> 1] / 1000).toFixed(1)} |`)
}
own?.rest(); process.exit(0)
