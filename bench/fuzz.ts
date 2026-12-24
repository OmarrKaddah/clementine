import { writeFileSync } from 'node:fs'
import { FACTS, fuzzPortal } from './fuzz-portal.ts'
import { finished, makeService } from '../tests/helpers.ts'
import type { AppEvent } from '../src/application/ports.ts'
import { norm } from '../src/domain/text.ts'

/** npx tsx bench/fuzz.ts FROM TO [-v]. Seeds below 1000 are for fixing things; 5000 and up are only ever scored. */
const [from, to] = [+(process.argv[2] ?? 1), +(process.argv[3] ?? 40)], verbose = process.argv.includes('-v')
const s = makeService(), T = { portals: 0, sent: 0, values: 0, wrong: 0, decoys: 0, asked: 0, needless: 0, stuck: 0, ms: [] as number[] }, why: string[] = []
async function one(seed: number) {
  const p = await fuzzPortal(seed), c = s.create('schengen', `s${seed}`, p.url); s.setFacts(c.id, FACTS); let stuck = ''
  const on = (e: AppEvent) => {
    if (e.type !== 'gate' || e.gate.caseId !== c.id) return; const g = e.gate
    if (g.type === 'sign') return void s.answer(g.id, { ok: true, hash: g.sign!.hash })
    if (g.type !== 'question') { stuck = `${g.type}: ${g.title} | ${g.detail}`; return void s.stop(c.id) }
    const a: Record<string, string> = {}
    for (const f of g.fields!) {
      if (p.fields.some((x) => x.decoy && norm(f.section) === norm(x.section))) { T.asked++; a[f.id] = f.required ? 'x' : ''; continue }
      const t = p.fields.find((x) => !x.decoy && norm(f.title).includes(norm(x.label)) && norm(f.section) === norm(x.section)) ?? p.fields.find((x) => !x.decoy && (x.q.k === f.key || norm(f.title).includes(norm(x.label))))
      T.asked++; if (t && t.q.k in FACTS) { T.needless++; why.push(`${seed} asked ${JSON.stringify([p.traits.layout, p.traits.choice, p.traits.dateStyle, p.traits.shadow ? 'shadow' : p.traits.frame ? 'frame' : p.traits.spa ? 'spa' : ''])}: "${f.title}" in "${f.section}" key=${f.key} ${f.error ?? ''}`) }
      a[f.id] = t ? (f.options.length ? f.options.find((o) => norm(o) === norm(t.answer)) ?? f.options[0] : t.answer) : f.required ? f.options[0] ?? 'x' : ''
    }
    try { s.answer(g.id, { ok: true, answers: a }) } catch (x) { stuck = String(x); s.stop(c.id) }
  }
  s.events.on('event', on); const done = finished(s, c.id); await s.run(c.id)
  const timer = setTimeout(() => { stuck ||= 'timeout: ' + s.runOf(c.id)?.now; s.stop(c.id) }, 25_000), r = await done; clearTimeout(timer); s.events.off('event', on)
  T.portals++; if (r.state === 'done' && p.submitted() === 1) T.sent++; else { T.stuck++; why.push(`${seed} NOT SENT ${r.state} ${stuck || r.error || r.now} ${JSON.stringify(p.traits)}`) }
  if (p.submitted()) for (const f of p.fields) { const g = p.got(f); T.values++; if (!f.accept.includes(g)) { if (f.decoy) T.decoys++; T.wrong++; why.push(`${seed} WRONG ${f.section} | ${f.label} = "${g}" wanted "${f.accept}" ${JSON.stringify(p.traits)}`) } }
  T.ms.push(r.stats.activeMs); s.remove(c.id); p.close()
}
const queue = Array.from({ length: to - from + 1 }, (_, i) => from + i)
await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const x = queue.shift()!; try { await one(x) } catch (e) { why.push(`${x} CRASH ${String(e).slice(0, 200)}`); T.portals++ } } }))
T.ms.sort((a, b) => a - b)
console.log(`Portals ${T.portals}. Sent ${T.sent}. Values ${T.values}, wrong ${T.wrong} (${T.decoys} typed into other people's fields). Questions ${T.asked}, needless ${T.needless}. Median work ${Math.round(T.ms[T.ms.length >> 1])} ms`)
if (verbose) [...new Set(why)].forEach((w) => console.log('  ' + w)); writeFileSync('/tmp/fuzz.txt', why.join('\n'))
await s.close(); process.exit(0)
