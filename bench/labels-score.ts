import { DEV, HELD, HELD2, HELD3, toField } from './labels.ts'
import { OFFICIAL, officialField } from './labels-official.ts'
import { mapField } from '../src/domain/lexicon.ts'
export interface Score { total: number; right: number; wrong: string[]; declined: string[] }
export function score(rows: typeof DEV): Score { return tally(rows.map((r) => ({ f: toField(r), want: r[4], name: `${r[0]} | ${r[1]} | ${r[2]}` }))) }
export const scoreOfficial = (id: string) => tally(OFFICIAL.find((s) => s.id === id)!.rows.map((r) => ({ f: officialField(r), want: r[2], name: `${id} | ${r[0]} | ${r[1]}` })))
function tally(rows: { f: ReturnType<typeof toField>; want: string | null; name: string }[]): Score {
  const r: Score = { total: rows.length, right: 0, wrong: [], declined: [] }
  for (const { f, want, name } of rows) { const m = mapField(f); if (m.key === want) r.right++; else (m.key === null ? r.declined : r.wrong).push(`${name} -> ${m.key} (want ${want}, ${m.confidence.toFixed(2)} ${m.reason ?? ''})`) }
  return r
}
if (import.meta.url === `file://${process.argv[1]}`) {
  // Failures in locked sets are counted, never listed: seeing them would end their use as held-out data.
  const line = (n: string, r: Score, show: boolean) => { console.log(`${n}: ${r.right}/${r.total} right, ${r.wrong.length} wrong, ${r.declined.length} left to ask`); if (show && process.argv.includes('-v')) [...r.wrong.map((x) => 'WRONG ' + x), ...r.declined.map((x) => 'ask   ' + x)].forEach((x) => console.log('   ' + x)) }
  for (const [n, rows] of [['videx', DEV], ['ds160/uk/fr', HELD], ['ca/jp', HELD2], ['au/in', HELD3]] as const) line(n, score(rows), true)
  for (const s of OFFICIAL) line(`${s.id} ${s.language} (${s.use})`, scoreOfficial(s.id), s.use === 'tune')
}
