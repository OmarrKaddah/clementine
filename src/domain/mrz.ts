/** ICAO 9303 machine readable zone. Check digits prove the read; nothing here is guessed by a model. */
const WEIGHTS = [7, 3, 1]
const val = (c: string) => (c === '<' ? 0 : c >= '0' && c <= '9' ? +c : c.charCodeAt(0) - 55)
export const checkDigit = (s: string) => [...s].reduce((sum, c, i) => sum + val(c) * WEIGHTS[i % 3], 0) % 10

const TO_DIGIT: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8', T: '7', A: '4' }
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' }
const digits = (s: string) => [...s].map((c) => TO_DIGIT[c] ?? c).join('')
const letters = (s: string) => [...s].map((c) => TO_LETTER[c] ?? c).join('')

export interface Mrz {
  documentCode: string; issuingCountry: string; surname: string; givenNames: string; number: string
  nationality: string; dateOfBirth: string; sex: 'male' | 'female' | 'other'; expiryDate: string; personalNumber: string
  /** Each check digit, by field. `composite` covers the whole second line. */
  checks: { number: boolean; dateOfBirth: boolean; expiryDate: boolean; composite: boolean }
  valid: boolean
  lines: [string, string]
  /** The names line had all 44 characters. No check digit covers it, so a short or long read is the only warning. */
  wholeNames: boolean
}

const isoDate = (yymmdd: string, kind: 'birth' | 'expiry', now: Date) => {
  const yy = +yymmdd.slice(0, 2), mm = yymmdd.slice(2, 4), dd = yymmdd.slice(4, 6)
  const cut = now.getUTCFullYear() % 100
  const year = kind === 'birth' ? (yy > cut ? 1900 + yy : 2000 + yy) : 2000 + yy
  return `${year}-${mm}-${dd}`
}

/** Try OCR look-alikes until the check digit agrees. Only swaps that are visually confusable are tried. */
const PAIRS = [['0', 'O'], ['1', 'I'], ['2', 'Z'], ['5', 'S'], ['6', 'G'], ['8', 'B']]
function repair(field: string, check: string): string {
  const want = digits(check)
  if (String(checkDigit(field)) === want) return field
  const spots = [...field].map((c, i) => ({ i, alt: PAIRS.find((p) => p.includes(c))?.find((x) => x !== c) })).filter((s) => s.alt)
  // Fewest swaps wins, and only if exactly one candidate fits. Two candidates mean the digit cannot decide.
  const hits: { s: string; n: number }[] = []
  for (let mask = 1; mask < 1 << Math.min(spots.length, 8); mask++) {
    const a = [...field]
    spots.forEach((s, b) => { if (mask & (1 << b)) a[s.i] = s.alt! })
    if (String(checkDigit(a.join(''))) === want) hits.push({ s: a.join(''), n: mask.toString(2).replace(/0/g, '').length })
  }
  const least = Math.min(...hits.map((h) => h.n)), best = hits.filter((h) => h.n === least)
  return best.length === 1 ? best[0].s : field
}

/** Other readings of a number that look alike and leave its check digit unchanged. */
export function twins(s: string): string[] {
  const want = checkDigit(s.padEnd(9, '<')), spots = [...s].flatMap((c, i) => PAIRS.filter((p) => p.includes(c)).map((p) => ({ i, alt: p.find((x) => x !== c)! }))).slice(0, 8), out: string[] = []
  for (let mask = 1; mask < 1 << spots.length; mask++) { const a = [...s]; spots.forEach((x, b) => { if (mask & (1 << b)) a[x.i] = x.alt }); const t = a.join(''); if (checkDigit(t.padEnd(9, '<')) === want) out.push(t) }
  return out
}

export function parseMrz(text: string, now = new Date()): Mrz | null {
  const lines = text.toUpperCase().split(/\r?\n/).map((l) => l.replace(/[«‹(\[{]/g, '<').replace(/\s/g, '').replace(/[^A-Z0-9<]/g, ''))
  for (let i = 0; i < lines.length - 1; i++) {
    let l1 = lines[i]
    const start = l1.search(/P[<A-Z][A-Z0-9]{3}[A-Z]/)
    if (start < 0 || !l1.includes('<')) continue
    l1 = l1.slice(start)
    const next = lines.slice(i + 1).find((l) => l.length >= 28)
    if (!next || l1.length < 20) continue
    const wholeNames = l1.length === 44
    // OCR often reads runs of filler as K, C, E or S; trailing noise after the name is filler.
    l1 = l1.replace(/<[KCESL<]{4,}$/g, (m) => '<'.repeat(m.length)).padEnd(44, '<').slice(0, 44)
    // A speck at the edge reads as an extra character. The alignment whose dates and check digits fit is the right one.
    const fit = (s: string) => { const d = digits(s.slice(13, 19)), x = digits(s.slice(21, 27)); return [[digits(s.slice(0, 9)) && s.slice(0, 9), s[9]], [d, s[19]], [x, s[27]]].filter(([v, c]) => c && String(checkDigit(v)) === digits(c)).length + (/^\d{6}$/.test(d) && /^\d{6}$/.test(x) && /[MF<]/.test(s[20] ?? '') ? 1 : 0) }
    const l2raw = [0, 1, 2, 3].filter((o) => next.length - o >= 28).map((o) => next.slice(o, o + 44)).reduce((a, b) => (fit(b) > fit(a) ? b : a))
    const l2 = l2raw.length === 44 ? l2raw : l2raw.slice(0, 28) + l2raw.slice(28).padEnd(16, '<')
    const number = repair(l2.slice(0, 9), l2[9]), dob = digits(l2.slice(13, 19)), exp = digits(l2.slice(21, 27))
    if (!/^\d{6}$/.test(dob) || !/^\d{6}$/.test(exp)) continue
    const [sur, given = ''] = letters(l1.slice(5)).split('<<').filter(Boolean)
    // "ALI<K<KKKIIL" is a name followed by misread filler.
    const tail = given.replace(/<[KC]<[KCLIES<]*$/, '').replace(/<[KCLI]{5,}<*$/, '')
    const composite = number + digits(l2[9]) + dob + digits(l2[19]) + exp + digits(l2.slice(27, 28)) + l2.slice(28, 42) + (l2[42] === '<' ? '<' : digits(l2[42]))
    const eq = (s: string, c: string) => String(checkDigit(s)) === digits(c)
    const checks = { number: eq(number, l2[9]), dateOfBirth: eq(dob, l2[19]), expiryDate: eq(exp, l2[27]), composite: eq(composite, l2[43]) }
    const clean = (s: string) => s.replace(/</g, ' ').replace(/\s+/g, ' ').trim()
    return {
      documentCode: clean(l1.slice(0, 2)), issuingCountry: clean(letters(l1.slice(2, 5))), surname: clean(sur ?? ''), givenNames: clean(tail),
      number: clean(number), nationality: clean(letters(l2.slice(10, 13))), dateOfBirth: isoDate(dob, 'birth', now),
      sex: l2[20] === 'M' ? 'male' : l2[20] === 'F' ? 'female' : 'other', expiryDate: isoDate(exp, 'expiry', now), personalNumber: clean(l2.slice(28, 42)),
      checks, valid: checks.number && checks.dateOfBirth && checks.expiryDate, lines: [l1, l2], wholeNames,
    }
  }
  return null
}

export function formatMrz(p: { country: string; surname: string; givenNames: string; number: string; nationality: string; dateOfBirth: string; sex: string; expiryDate: string }): [string, string] {
  const t = (s: string) => s.toUpperCase().normalize('NFKD').replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '')
  const ymd = (d: string) => (d ? d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) : '<<<<<<')
  const l1 = `P<${t(p.country).padEnd(3, '<').slice(0, 3)}${t(p.surname)}<<${t(p.givenNames)}`.padEnd(44, '<').slice(0, 44)
  const n = t(p.number).padEnd(9, '<').slice(0, 9), b = ymd(p.dateOfBirth), e = ymd(p.expiryDate), opt = '<'.repeat(14)
  const sx = p.sex === 'male' ? 'M' : p.sex === 'female' ? 'F' : '<'
  const body = `${n}${checkDigit(n)}${t(p.nationality).padEnd(3, '<').slice(0, 3)}${b}${checkDigit(b)}${sx}${e}${checkDigit(e)}${opt}0`
  return [l1, body + checkDigit(n + checkDigit(n) + b + checkDigit(b) + e + checkDigit(e) + opt + '0')]
}
