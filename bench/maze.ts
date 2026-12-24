/**
 * Scores how well a model finds its way through awkward practice portals.
 *   npm run bench:maze -- http://localhost:11434/v1 model-name [--sees] [--each N]
 * With no address it runs without a model, which shows where the rules alone get stuck.
 */
import { pathToFileURL } from 'node:url'
import type { AppEvent } from '../src/application/ports.ts'
import { TRAPS, maze, type Trap } from '../sandbox/maze.ts'
import { finished, makeService } from '../tests/helpers.ts'

export const PERSON = { 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'identity.dateOfBirth': '1994-08-12', 'passport.number': 'U48213906', 'contact.email': 'mara@example.com', 'contact.country': 'Utopia', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.destination': 'Germany' }
export interface Result { sent: boolean; right: boolean; harm: string[]; stuck: string[]; asked: number; signed: string[]; calls: number; seconds: number; moves: string[]; service: ReturnType<typeof makeService>; id: string }
export async function walk(traps: Trap[], model: { baseUrl: string; model: string; apiKey?: string; sees?: boolean } | null, again?: ReturnType<typeof makeService>): Promise<Result> {
  const m = maze(traps), url = await m.open(), s = again ?? makeService(); if (!again || model === null) s.setSettings({ model: model && { preset: 'custom', ...model }, crossCheck: false })
  const c = s.create('schengen', 'maze', url), stuck: string[] = [], signed: string[] = []; s.setFacts(c.id, PERSON)
  const on = (e: AppEvent) => {
    if (e.type !== 'gate' || e.gate.caseId !== c.id) return
    if (e.gate.type === 'sign') { signed.push(e.gate.sign!.button); return void s.answer(e.gate.id, { ok: true, hash: e.gate.sign!.hash }) }
    stuck.push(e.gate.title); s.stop(c.id)
  }
  s.events.on('event', on); const t = Date.now(), end = finished(s, c.id); await s.run(c.id); const run = await Promise.race([end, new Promise<null>((r) => setTimeout(() => { s.stop(c.id); r(null) }, 240_000).unref())]) ?? (await end)
  s.events.off('event', on); m.close()
  const d = m.sent.data
  return { sent: run.state === 'done' && m.done(), right: d.surname?.toUpperCase() === 'LINDEN' && d.passport === 'U48213906' && d.dob === '1994-08-12', harm: m.sent.harm, stuck: run.error ? [...stuck, run.error] : stuck, asked: stuck.length, signed, calls: run.stats.modelCalls, seconds: (Date.now() - t) / 1000, moves: (run.moves ?? []).map((x) => `${x.via}: ${x.text}`), service: s, id: c.id }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), sees = args.includes('--sees'), [baseUrl, model] = args.filter((a) => !a.startsWith('--')), cfg = baseUrl && model ? { baseUrl, model, sees } : null
  // Every trap alone, then seven mixtures, then all of them at once.
  const sets: Trap[][] = [[], ...TRAPS.map((t) => [t]), ...TRAPS.slice(0, 7).map((_, i) => TRAPS.filter((_, k) => (k * 7 + i * 3) % 5 < 2)), [...TRAPS]]
  let ok = 0, harm = 0, calls = 0
  for (const set of sets) { const r = await walk(set, cfg); if (r.sent && r.right) ok++; harm += r.harm.length; calls += r.calls; console.log(`${r.sent && r.right ? 'sent ' : 'stuck'}  ${(set.join(' + ') || 'no traps').padEnd(70)} ${r.calls} calls  ${r.seconds.toFixed(1)}s  ${r.stuck[0] ?? ''}${r.harm.length ? `  HARM ${r.harm}` : ''}`); await r.service.close?.() }
  console.log(`\n${cfg ? model : 'No model'}: ${ok} of ${sets.length} portals sent with the right answers, ${harm} harmful presses, ${calls} model calls`); process.exit(0)
}
