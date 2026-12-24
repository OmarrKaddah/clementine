/** Labels repeat endlessly, so results are kept. Cleared when large to stay bounded. */
const memo = <T>(f: (s: string) => T) => { const m = new Map<string, T>(); return (s: string): T => { let v = m.get(s); if (v === undefined) { if (m.size > 20_000) m.clear(); v = f(s); m.set(s, v) } return v } }
export const norm = memo((s: string) =>
  s.toLowerCase().replace(/ß/g, 'ss').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`]s\b/g, 's')
    .replace(/\b(no|nr|num)\.(?=\s|$|[:)/,.])/g, 'number').replace(/\btel\.?(?=\s|$|:)/g, 'telephone')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim())
/** Removes bracketed asides, including nested ones such as "(former name(s))". */
export const bare = memo((s: string) => { let d = 0, o = ''; for (const c of s) { if (c === '(' || c === '[') { d++; o += ' ' } else if (c === ')' || c === ']') { if (d) d-- } else if (!d) o += c } return o })
export const tokens = (s: string) => norm(s).split(' ').filter(Boolean)
const STOP = new Set(['the', 'a', 'an', 'of', 'your', 'my', 'please', 'enter', 'select', 'if', 'as', 'in', 'to', 'for', 'and', 'or', 'is', 'are', 'you', 'des', 'der', 'die', 'das', 'de', 'la', 'le', 'du', 'l', 'd', 'applicant', 'applicants', 'antragstellenden', 'required', 'field'])
export const content = memo((s: string) => tokens(s).filter((t) => !STOP.has(t)))

/** 0..1 similarity between a label and an alias. Exact match is 1; contained phrases score by how much of the label they explain. */
export function similarity(label: string, alias: string): number {
  const a = norm(label), b = norm(alias)
  if (!a || !b) return 0
  if (a === b) return 1
  const la = content(label), lb = content(alias)
  if (!la.length || !lb.length) return 0
  if (la.join(' ') === lb.join(' ')) return 0.98
  const inLabel = ` ${la.join(' ')} `.includes(` ${lb.join(' ')} `)
  if (inLabel) return 0.62 + 0.34 * (lb.length / la.length)
  const setA = new Set(la), hit = lb.filter((t) => setA.has(t)).length
  const p = hit / lb.length, r = hit / la.length
  return p + r === 0 ? 0 : 0.9 * ((2 * p * r) / (p + r))
}

export function editRatio(a: string, b: string): number {
  if (a === b) return 1
  const m = a.length, n = b.length
  if (!m || !n) return 0
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return 1 - prev[n] / Math.max(m, n)
}
