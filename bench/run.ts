import { cpus } from 'node:os'
import { startSandbox } from '../sandbox/portal.ts'
import { demoDocuments, persona } from '../sandbox/documents.ts'
import { applicant, finished, makeService } from '../tests/helpers.ts'
import { closeOcr } from '../src/infrastructure/documents.ts'
import { DEV, HELD, HELD2, HELD3 } from './labels.ts'
import { score } from './labels-score.ts'

const N = +(process.argv[2] ?? 10), latency = +(process.argv[3] ?? 0), p = persona(), docs = await demoDocuments()
const mmm = (iso: string) => `${iso.slice(8)}-${new Date(iso).toLocaleString('en', { month: 'short', timeZone: 'UTC' }).toUpperCase()}-${iso.slice(0, 4)}`
const want: Record<string, string> = { surname: 'LINDEN', given: 'MARA ELISE', dob_d: '12', dob_m: 'August', dob_y: '1994', birthcity: 'PORT ELIN', birthcountry: 'Utopia', sex: 'F', civil: 'Never married', nationality: 'Utopia', sp_surname: '', sp_dob: '', g_surname: '', g_given: '', ppno: p.number, ppissue: mmm(p.issue), ppexpiry: mmm(p.expiry), ppauth: 'MOI PORT ELIN', rpno: '', rpexpiry: '', addr: '14 Harbour Street', city: 'Port Elin', zip: '44170', country: 'Utopia', email: 'mara.linden@example.com', phone: '+999 55 010 4417', occ: 'Engineer', employer: 'Elin Harbour Works', emp_phone: '+999 55 010 2000', purpose: 'Holiday or tourism', arrive: p.arrival, leave: p.departure, entries: 'One', hotel: 'Hotel Fjordlys', hoteladdr: '3 Bryggegata', hotelcity: 'Nordhavn', payer: 'self', refused: 'no', visited: 'no', photo: 'photo.png', passport: 'passport.png', insurance: 'insurance.pdf', declare: 'yes' }
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const box = await startSandbox({ latencyMs: latency }), active: number[] = [], fill: number[] = [], read: number[] = [], misses: string[] = []; let sent = 0, fields = 0
for (let i = 0; i < N; i++) {
  const s = makeService({ sandboxUrl: box.url }), c = s.create('norvania'); const t = performance.now()
  for (const d of docs) await s.addDocument(c.id, d.name, d.mime, d.data)
  read.push(performance.now() - t); s.setFacts(c.id, p.answers)
  applicant(s, { '!Postal code': '44170', 'Have you visited Norvania in the last five years?': 'No' }, { portal: () => (s as any).runners.get(c.id)?.portal.page })
  const before = box.submissions.length, done = finished(s, c.id); await s.run(c.id); const r = await done
  active.push(r.stats.activeMs); fill.push(r.stats.fillMs); fields = r.stats.fields; if (r.state === 'done') sent++
  const got = box.submissions[before] ?? {}; for (const [k, v] of Object.entries(want)) if (got[k] !== v) misses.push(`run ${i + 1}: ${k} was "${got[k]}", wanted "${v}"`)
  await s.close()
}
const total = N * Object.keys(want).length
console.log(`Machine: ${cpus().length} cores, ${cpus()[0].model.trim()}. Practice portal on the same machine, ${latency} ms added per request. No model.`)
console.log(`Applications sent: ${sent}/${N}`)
console.log(`Values right, including those that must stay blank: ${total - misses.length}/${total}`); misses.slice(0, 10).forEach((m) => console.log('  ' + m))
console.log(`Seven documents read: ${Math.round(med(read))} ms median`)
console.log(`Agent working time, start page to signature and submission: ${Math.round(med(active))} ms median, ${Math.round(Math.max(...active))} ms worst`)
console.log(`Of that, typing ${fields} answers: ${Math.round(med(fill))} ms median`)
for (const [n, rows] of [['VIDEX labels, English and German', DEV], ['DS-160, UK, French set', HELD], ['Canada, Japan set', HELD2], ['Australia, India set', HELD3]] as const) { const r = score(rows); console.log(`${n}: ${r.right}/${r.total} right, ${r.wrong.length} wrong, ${r.declined.length} left to ask`) }
await box.close(); await closeOcr(); process.exit(0)
