import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import type { Worker } from 'tesseract.js'
import { parseMrz } from '../domain/mrz.ts'
import { bands, cut, evenLight, shrink, stretch, tilt, toGray, toPng, turn, type Band, type Gray } from './image.ts'

const require = createRequire(import.meta.url)
export interface ReadResult { text: string; pages: string[]; method: 'text' | 'ocr' | 'none'; image?: { width: number; height: number } }

const here = dirname(fileURLToPath(import.meta.url)), OPTS = { gzip: true, cacheMethod: 'none' as const, errorHandler: () => {} }
let page: Promise<Worker> | null = null, lines: Promise<Worker> | null = null
const pageReader = () => (page ??= import('tesseract.js').then((t) => t.createWorker('eng', 1, { ...OPTS, langPath: join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int') })))
/** A second reader that knows only the typeface and alphabet of passport machine readable lines. */
const lineReader = () => (lines ??= import('tesseract.js').then(async (t) => { const w = await t.createWorker('mrz', 1, { ...OPTS, langPath: join(here, 'ocr-model') }); await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: '6' as never }); return w }))
/** Arabic is read only when English makes little sense of the page. */
let arabic: Promise<Worker> | null = null
const arabicReader = () => (arabic ??= import('tesseract.js').then((t) => t.createWorker('ara', 1, { ...OPTS, langPath: join(dirname(require.resolve('@tesseract.js-data/ara/package.json')), '4.0.0_best_int') })))
/** Starts both readers while the applicant is still choosing files. */
export const warmOcr = () => { void pageReader().catch(() => {}); void lineReader().catch(() => {}) }
export async function closeOcr() { const w = [page, lines, arabic]; page = lines = arabic = null; for (const x of w) if (x) await (await x).terminate() }

/** A real machine-readable line is ICAO characters, long enough, and padded with filler. A stray `<` in noise is not. */
const looksLikeMrz = (t: string) => t.split('\n').some((l) => { const s = l.replace(/\s/g, '').toUpperCase(); return s.length >= 30 && s.length <= 48 && /^[A-Z0-9<]+$/.test(s) && (s.startsWith('P') || (s.match(/</g) ?? []).length >= 5) })
/** Finds the two machine readable lines wherever they are and whichever way up, and reads only those. */
async function readMrz(g: Gray, angle: number, deadline: number): Promise<{ text: string; quarter: number } | null> {
  const w = await lineReader(), f = Math.max(1, Math.ceil(Math.max(g.w, g.h) / 1000)), small = shrink(g, 1000)
  let seen: { text: string; quarter: number } | null = null
  const flat = cut(small, angle, 0, 0, small.w, small.h), rows = bands(flat).filter((b) => b.x1 - b.x0 > flat.w * 0.3)
  const pairs: { a: Band; b: Band; s: number }[] = []
  rows.forEach((a, i) => { for (const b of rows.slice(i + 1, i + 3)) { const ha = a.y1 - a.y0, hb = b.y1 - b.y0, gap = b.y0 - a.y1; if (gap < 3.2 * Math.max(ha, hb) && Math.max(ha, hb) < 2.4 * Math.min(ha, hb)) pairs.push({ a, b, s: a.dense + b.dense }) } })
  // Lines that touch after blurring come out as one tall band.
  rows.forEach((a) => pairs.push({ a, b: a, s: a.dense * 1.6 }))
  pairs.sort((x, y) => y.s - x.s)
  for (const p of pairs.slice(0, 3)) for (const [r, lo] of [[0.9, 0.02], [0.5, 0.05]]) {
    if (performance.now() > deadline) return seen
    const hh = Math.max(p.a.y1 - p.a.y0, p.b.y1 - p.b.y0), one = p.a === p.b, x0 = Math.max(0, Math.min(p.a.x0, p.b.x0) - hh * 2), x1 = Math.min(flat.w, Math.max(p.a.x1, p.b.x1) + hh * 2), y0 = p.a.y0 - hh * (one ? 0.6 : 1), y1 = p.b.y1 + hh * (one ? 0.6 : 1)
    const mx = small.w / 2, my = small.h / 2, X = (x0 - mx) * f + g.w / 2, Y = (y0 - my) * f + g.h / 2, cw = (x1 - x0) * f, ch = (y1 - y0) * f, tall = (one ? hh / 2.6 : hh) * f, k = Math.min(4, Math.max(0.4, 34 / tall))
    let strip = cut(g, angle, X, Y, cw, ch, k)
    // A page photographed at a slant leaves these lines at their own small angle.
    const own = tilt(shrink(strip, 1100), 3, 0.5).angle; if (Math.abs(own) > 0.12) strip = cut(strip, own, 0, -8, strip.w, strip.h + 16)
    strip = stretch(evenLight(strip, Math.round(34 * r * 1.6)), lo, 0.6)
    for (const q of [0, 2]) {
      const text = (await w.recognize(toPng(turn(strip, q)))).data.text, m = parseMrz(text)
      if (m?.valid) return { text, quarter: q }
      if (!seen && (m || looksLikeMrz(text))) seen = { text, quarter: q }
      if (m) break
    }
  }
  return seen
}
/** Rebuilds rows from where the words sit, with a tab between columns, the same shape a digital PDF gives. */
function rowsOf(d: { blocks: { paragraphs: { lines: { words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] }[] | null }): string {
  const lines = (d.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words.filter((w) => w.text.trim() && w.confidence > 20)))).filter((l) => l.length)
  const rows: { y: number; h: number; w: (typeof lines)[0] }[] = []
  for (const l of lines) {
    const y = l.reduce((s, w) => s + (w.bbox.y0 + w.bbox.y1) / 2, 0) / l.length, h = [...l].map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)[l.length >> 1], r = rows.find((q) => Math.abs(q.y - y) < 0.5 * Math.max(4, Math.min(q.h, h)))
    if (r) r.w.push(...l); else rows.push({ y, h, w: [...l] })
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => r.w.sort((a, b) => a.bbox.x0 - b.bbox.x0).reduce((s, w, i, a) => s + (i ? (w.bbox.x0 - a[i - 1].bbox.x1 > r.h * 1.4 ? '\t' : ' ') : '') + w.text, '')).join('\n')
}
async function recognise(buf: Buffer): Promise<string> {
  const g0 = await toGray(buf), s = shrink(g0, 700), up = tilt(s), side = tilt(turn(s, 1)), first = up.score * s.h >= side.score * s.w ? 0 : 1, until = performance.now() + 9000
  const w = await pageReader(), read = async (x: Gray) => { const d = (await w.recognize(toPng(stretch(evenLight(x, 60), 0.01, 0.5)), {}, { blocks: true })).data; return { text: rowsOf(d) || d.text, confidence: d.confidence } }
  const upright = (x: Gray, a: number, q: number) => turn(cut(x, a, 0, 0, x.w, x.h, Math.min(3, Math.max(1, 1800 / x.w))), q)
  // Both readers work at once, on the likely guess that the page is the right way up.
  const early = read(upright(turn(g0, first), (first ? side : up).angle, 0)); early.catch(() => {})
  let quarter = first, angle = (first ? side : up).angle, g = turn(g0, first), mrz = await readMrz(g, angle, until)
  if (!mrz || !parseMrz(mrz.text)?.valid) { const g2 = turn(g0, 1 - first), a2 = (first ? up : side).angle, other = await readMrz(g2, a2, until); if (other && (!mrz || parseMrz(other.text)?.valid)) { mrz = other; quarter = 1 - first; angle = a2; g = g2 } }
  // Noise that only looks a bit like a machine-readable line must not turn the page or hide the real text.
  if (mrz && !parseMrz(mrz.text) && !looksLikeMrz(mrz.text)) mrz = null
  const lined = mrz && parseMrz(mrz.text), oriented = !!(lined || (mrz && looksLikeMrz(mrz.text)))
  const q = oriented ? mrz!.quarter : 0, straight = quarter === first && q === 0 ? null : upright(g, angle, q)
  let page = straight ? await read(straight) : await early
  // Nothing readable and no machine readable lines to tell the way up: try it upside down.
  if (!oriented && page.confidence < 45) { const flip = await read(turn(straight ?? upright(g, angle, 0), 2)); if (flip.confidence > page.confidence) page = flip }
  if (!lined?.valid && page.confidence < 72) {
    // The contrast stretch that helps passport photos washes Arabic letter shapes out, so Arabic is read after evening the light only.
    const x = straight ?? upright(g, angle, 0), a = (await (await arabicReader()).recognize(toPng(evenLight(x, 60)))).data
    if (a.confidence > page.confidence && (a.text.match(/[\u0621-\u064A]/g) ?? []).length > 20) return lined ? `${mrz!.text}\n${a.text}` : a.text
  }
  return lined ? `${mrz!.text}\n${page.text}` : page.text
}

/** Joins the pieces of one printed row in reading order. Arabic runs from the right. */
function row(r: { x: number; end: number; s: string; h: number }[]): string {
  // Many PDFs store Arabic letter by letter, in the shapes they are printed in.
  for (const i of r) i.s = i.s.normalize(/[\uFB50-\uFDFF\uFE70-\uFEFF]/.test(i.s) ? 'NFKC' : 'NFC')
  const t = r.map((i) => i.s).join(''), rtl = (t.match(/[\u0621-\u064A]/g) ?? []).length > (t.match(/[A-Za-z]/g) ?? []).length, mid = (i: { x: number; end: number }) => (i.x + i.end) / 2
  // Connected Arabic letters can overlap, so order by the middle of each piece rather than its left edge.
  r.sort((a, b) => (rtl ? mid(b) - mid(a) : mid(a) - mid(b)))
  return r.reduce((s, it, i) => s + (i === 0 ? '' : rtl ? ((g) => (g > it.h * 1.6 ? '\t' : g > it.h * 0.12 ? ' ' : ''))(r[i - 1].x - it.end) : it.x - r[i - 1].end > 12 ? '\t' : ' ') + it.s, '')
}
export async function readDocument(buf: Buffer): Promise<ReadResult> {
  if (buf.subarray(0, 5).toString() === '%PDF-') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const base = dirname(require.resolve('pdfjs-dist/package.json'))
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: join(base, 'standard_fonts') + '/', verbosity: 0 }).promise
    const pages: string[] = []; let method: ReadResult['method'] = 'text'
    for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
      const page = await pdf.getPage(p), content = await page.getTextContent()
      const rows = new Map<number, { x: number; end: number; s: string; h: number }[]>()
      for (const it of content.items) if ('str' in it && it.str.trim()) {
        const y = Math.round(it.transform[5] / 3)
        const row = rows.get(y) ?? rows.get(y + 1) ?? rows.get(y - 1) ?? []
        row.push({ x: it.transform[4], end: it.transform[4] + it.width, s: it.str, h: Math.abs(it.transform[3]) || 10 }); if (![...rows.values()].includes(row)) rows.set(y, row)
      }
      let text = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => row(r)).join('\n')
      if (text.replace(/\s/g, '').length < 20) {
        const vp = page.getViewport({ scale: 2.2 }), c = createCanvas(vp.width, vp.height)
        await page.render({ canvas: c as never, canvasContext: c.getContext('2d') as never, viewport: vp }).promise
        text = await recognise(c.toBuffer('image/png')); method = 'ocr'
      }
      pages.push(text)
    }
    return { text: pages.join('\n'), pages, method }
  }
  let img
  try { img = await loadImage(buf) } catch { const t = buf.toString('utf8'); return /\u0000/.test(t) ? { text: '', pages: [], method: 'none' } : { text: t, pages: [t], method: 'text' } }
  const text = await recognise(buf)
  return { text, pages: [text], method: 'ocr', image: { width: img.width, height: img.height } }
}
