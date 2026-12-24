/** Picks the three trust settings by cost on the open sets, one form left out at a time. A wrong answer costs ten questions. */
import { DEV, HELD, HELD2, HELD3 } from './labels.ts'
import { OFFICIAL } from './labels-official.ts'
import { score, scoreOfficial } from './labels-score.ts'
import { P, resetMatcher } from '../src/domain/lexicon.ts'
const folds = [...[DEV, HELD, HELD2, HELD3].map((r) => () => score(r)), ...OFFICIAL.filter((s) => s.use === 'tune').map((s) => () => scoreOfficial(s.id))]
const cost = (r: ReturnType<typeof score>) => 10 * r.wrong.length + r.declined.length
const grid: { leftover: number; unfamiliar: number; accept: number; c: number[] }[] = []
for (const leftover of [0.55, 0.65, 0.72, 0.8, 0.9, 1]) for (const unfamiliar of [0.5, 0.7, 0.85, 1]) for (const accept of [0.62, 0.66, 0.7, 0.72, 0.75, 0.8, 0.85]) { Object.assign(P, { leftover, unfamiliar, accept }); resetMatcher(); grid.push({ leftover, unfamiliar, accept, c: folds.map((f) => cost(f())) }) }
const sum = (a: number[], skip = -1) => a.reduce((x, y, i) => (i === skip ? x : x + y), 0)
let cv = 0; folds.forEach((_, i) => { const best = grid.reduce((a, b) => (sum(b.c, i) < sum(a.c, i) ? b : a)); cv += best.c[i] })
const top = [...grid].sort((a, b) => sum(a.c) - sum(b.c)).slice(0, 6)
console.log('left-one-form-out cost', cv); top.forEach((g) => console.log(sum(g.c), g.leftover, g.unfamiliar, g.accept, g.c.join(' ')))
