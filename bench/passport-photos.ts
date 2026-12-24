import { writeFileSync } from 'node:fs'
import { DAMAGES, fontUsed, passport, type Damage } from './passports.ts'
import { classify, extract } from '../src/domain/documents.ts'
import { closeOcr, readDocument } from '../src/infrastructure/documents.ts'
import { norm } from '../src/domain/text.ts'

/** npx tsx bench/passport-photos.ts FROM TO [-v] [damage]. The figure that matters most is `false proof`: a wrong value marked as checked. */
const [from, to] = [+(process.argv[2] ?? 1), +(process.argv[3] ?? 5)], v = process.argv.includes('-v'), only = process.argv.slice(4).filter((x) => x !== '-v') as Damage[]
console.log('MRZ font:', fontUsed); let all = { n: 0, full: 0, wrong: 0, proof: 0 }
for (const d of only.length ? only : DAMAGES) {
  const t = { n: 0, full: 0, key: 0, wrong: 0, proof: 0, ms: 0 }, bad: string[] = []
  for (let s = from; s <= to; s++) {
    const p = await passport(s, d); if (process.env.SAVE) writeFileSync(`${process.env.SAVE}/${d}-${s}.${p.mime.slice(6)}`, p.data)
    const t0 = performance.now(), read = await readDocument(p.data), kind = classify(read.text, read.image), { facts } = extract(read.text, kind, { id: 'x', name: 'x' }); t.ms += performance.now() - t0; t.n++
    let ok = true, key = true
    for (const [k, w] of Object.entries(p.truth)) { const f = facts.find((x) => x.key === k); if (f && norm(String(f.value)) === norm(w)) continue; ok = false; if (/number|date/i.test(k)) key = false; if (f) { t.wrong++; if (f.status === 'verified') t.proof++; bad.push(`${d} ${s} ${k}: ${f.value} (${f.status}) not ${w}`) } }
    if (ok) t.full++; if (key) t.key++; if (!key) bad.push(`${d} ${s} unread as ${kind}`)
  }
  all = { n: all.n + t.n, full: all.full + t.full, wrong: all.wrong + t.wrong, proof: all.proof + t.proof }
  console.log(`${d.padEnd(12)} all seven values ${t.full}/${t.n}   number and dates ${t.key}/${t.n}   wrong ${t.wrong}   false proof ${t.proof}   ${Math.round(t.ms / t.n)} ms`); if (v) bad.forEach((b) => console.log('   ', b))
}
console.log(`total ${all.full}/${all.n} complete, ${all.wrong} wrong, ${all.proof} false proof`); await closeOcr(); process.exit(0)
