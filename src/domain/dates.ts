const MONTHS: Record<string, number> = {}
for (const loc of ['en', 'de', 'fr', 'es', 'it', 'pt', 'tr']) for (let m = 0; m < 12; m++) for (const month of ['long', 'short'] as const) {
  const n = new Intl.DateTimeFormat(loc, { month, timeZone: 'UTC' }).format(Date.UTC(2024, m, 15)).toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '')
  MONTHS[n] ??= m + 1
}
const pad = (n: number) => String(n).padStart(2, '0')
export function isoOf(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null
}
export const monthNumber = (s: string) => MONTHS[s.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '')] ?? null

export interface ParsedDate { iso: string; ambiguous: boolean }
/** Reads a written date. 03/04/2027 is flagged ambiguous rather than silently resolved. */
export function parseDate(s: string): ParsedDate | null {
  let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (m) { const iso = isoOf(+m[1], +m[2], +m[3]); return iso ? { iso, ambiguous: false } : null }
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th|er)?[\s\-./]+([A-Za-zÀ-ÿ]{3,10})\.?,?[\s\-./]+(\d{4})\b/)
  if (m && monthNumber(m[2])) { const iso = isoOf(+m[3], monthNumber(m[2])!, +m[1]); return iso ? { iso, ambiguous: false } : null }
  m = s.match(/\b([A-Za-zÀ-ÿ]{3,10})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/)
  if (m && monthNumber(m[1])) { const iso = isoOf(+m[3], monthNumber(m[1])!, +m[2]); return iso ? { iso, ambiguous: false } : null }
  m = s.match(/\b(\d{1,2})([-/.])(\d{1,2})\2(\d{4})\b/)
  if (m) {
    const [a, b, y] = [+m[1], +m[3], +m[4]]
    const dmy = isoOf(y, b, a), mdy = isoOf(y, a, b)
    if (dmy && mdy && dmy !== mdy) return { iso: dmy, ambiguous: m[2] !== '.' }
    return dmy ?? mdy ? { iso: (dmy ?? mdy)!, ambiguous: false } : null
  }
  return null
}

/** Finds the format a field asks for in its label, placeholder or hint, e.g. "TT.MM.JJJJ". */
export function detectFormat(hint: string): string | null {
  // Italian writes gg/mm/aaaa, Turkish gg.aa.yyyy. Put both into the common letters first.
  hint = hint.replace(/\bgg(\s?[-/. ]\s?)aa(\s?[-/. ]\s?)yyyy\b/i, 'dd$1mm$2yyyy').replace(/\bgg(\s?[-/. ]\s?)mm\b/i, 'dd$1mm')
  const m = hint.match(/\b([dDtTjJ]{1,2}|[mM]{1,3}|[yYjJaA]{2,4})\s?([-/. ])\s?([dDtTjJ]{1,2}|[mM]{1,3})\s?\2\s?([yYjJaA]{2,4}|[dDtTjJ]{1,2})\b/)
  if (!m) return null
  const part = (p: string) => (/^m/i.test(p) ? (p.length === 3 ? 'MMM' : 'MM') : p.length >= 3 ? 'YYYY' : /^[dt]/i.test(p) || p.length <= 2 ? 'DD' : 'YYYY')
  const f = [part(m[1]), part(m[3]), part(m[4])]
  if (f[2] === 'DD' && f[0] === 'DD') f[2] = 'YYYY'
  return new Set(f.map((x) => x[0])).size === 3 ? f.join(m[2]) : null
}
export function formatDate(iso: string, fmt: string): string {
  const [y, m, d] = iso.split('-')
  const mon = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(Date.parse(iso)).toUpperCase()
  return fmt.replace('YYYY', y).replace('MMM', mon).replace('MM', m).replace('DD', d)
}
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10)
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
