import { startSandbox } from '../sandbox/portal.ts'
import { demoDocuments, persona } from '../sandbox/documents.ts'
import { applicant, finished, makeService } from '../tests/helpers.ts'
import { closeOcr } from '../src/infrastructure/documents.ts'
const box = await startSandbox(), s = makeService({ sandboxUrl: box.url })
const c = s.create('norvania'); let t = performance.now()
for (const d of await demoDocuments()) { const r = await s.addDocument(c.id, d.name, d.mime, d.data); console.log(d.name, r.doc.type, r.facts, r.doc.notes) }
console.log('docs ms', performance.now() - t)
let v = s.view(s.get(c.id))
for (const f of Object.values(v.facts)) console.log(' ', f.key, '=', f.value, f.status, f.source.kind)
console.log('missing', v.missing); console.log(v.findings.map((f) => `${f.level}: ${f.title} | ${f.detail}`))
const p = persona(); console.log(s.setFacts(c.id, p.answers).errors)
const answers = { '!Postal code': '44170', 'Have you visited Norvania in the last five years?': 'No' }
const gates = applicant(s, answers, { portal: () => (s as any).runners.get(c.id)?.portal.page })
const done = finished(s, c.id); t = performance.now(); await s.run(c.id)
const run = await Promise.race([done, new Promise<any>((r) => setTimeout(() => r((s as any).runners.get(c.id).runner.run), 40000))])
console.log(run.state, run.now, run.error, run.stats, performance.now() - t)
for (const g of gates) console.log('gate', g.type, g.title, g.fields?.map((f) => [f.title, f.error, f.key]) ?? '', g.sign ? JSON.stringify(g.sign).slice(0, 600) : '')
for (const e of run.ledger) console.log('  ', e.page, '|', e.question, '=>', e.typed, '|', e.from, e.via, e.note ?? '')
console.log(box.submissions)
await s.close(); await box.close(); await closeOcr(); process.exit(0)
