import { createCanvas, loadImage } from '@napi-rs/canvas'

/** Grey pictures as plain bytes. Everything a phone photo needs before it can be read: turn, straighten, even out the light, find the lines. */
export interface Gray { w: number; h: number; d: Uint8Array }

/** Phones store the way up as a note beside the pixels. */
function orientation(b: Buffer): number {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return 1
  for (let p = 2; p + 4 < b.length && b[p] === 0xff; ) {
    const len = b.readUInt16BE(p + 2)
    if (b[p + 1] === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') {
      const t = p + 10; if (t + 8 > b.length) return 1
      const le = b[t] === 0x49, u16 = (o: number) => (o + 2 > b.length ? 0 : le ? b.readUInt16LE(o) : b.readUInt16BE(o)), ifd = t + (le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4))
      for (let i = 0, n = u16(ifd); i < n; i++) if (u16(ifd + 2 + i * 12) === 0x0112) return u16(ifd + 10 + i * 12) || 1
      return 1
    }
    p += 2 + len
  }
  return 1
}
export async function toGray(buf: Buffer, max = 2400): Promise<Gray> {
  const img = await loadImage(buf), k = Math.min(1, max / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
  const g = createCanvas(w, h).getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
  const s = g.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h)
  for (let i = 0, j = 0; j < d.length; i += 4, j++) d[j] = (s[i] * 77 + s[i + 1] * 150 + s[i + 2] * 29) >> 8
  const o = orientation(buf), out = { w, h, d }
  return o === 6 ? turn(out, 1) : o === 3 ? turn(out, 2) : o === 8 ? turn(out, 3) : out
}
/** Quarter turns clockwise. */
export function turn(g: Gray, q: number): Gray {
  if (!q) return g
  const { w, h, d } = g, W = q === 2 ? w : h, H = q === 2 ? h : w, o = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = d[y * w + x]; if (q === 2) o[(h - 1 - y) * W + (w - 1 - x)] = v; else if (q === 1) o[x * W + (h - 1 - y)] = v; else o[(w - 1 - x) * W + y] = v }
  return { w: W, h: H, d: o }
}
/** Samples a tilted rectangle of the picture into a new one, bilinear. `a` is the tilt in degrees around the picture's centre. */
export function cut(g: Gray, a: number, x0: number, y0: number, cw: number, ch: number, k = 1): Gray {
  const W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k)), o = new Uint8Array(W * H).fill(255), r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), mx = g.w / 2, my = g.h / 2, { w, h, d } = g
  for (let y = 0; y < H; y++) for (let x = 0, dy = y0 + y / k - my; x < W; x++) {
    const dx = x0 + x / k - mx, u = mx + dx * c - dy * s, v = my + dx * s + dy * c, ui = Math.floor(u), vi = Math.floor(v)
    if (ui < 0 || vi < 0 || ui >= w - 1 || vi >= h - 1) continue
    const fu = u - ui, fv = v - vi, p = vi * w + ui
    o[y * W + x] = (d[p] * (1 - fu) + d[p + 1] * fu) * (1 - fv) + (d[p + w] * (1 - fu) + d[p + w + 1] * fu) * fv
  }
  return { w: W, h: H, d: o }
}
export function shrink(g: Gray, max: number): Gray {
  const f = Math.max(1, Math.ceil(Math.max(g.w, g.h) / max)); if (f === 1) return g
  const w = Math.floor(g.w / f), h = Math.floor(g.h / f), o = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0, p = (y * f + j) * g.w + x * f; i < f; i++) s += g.d[p + i]; o[y * w + x] = s / (f * f) }
  return { w, h, d: o }
}
function sums(g: Gray) { const W = g.w + 1, s = new Float64Array(W * (g.h + 1)); for (let y = 0; y < g.h; y++) { let r = 0; for (let x = 0; x < g.w; x++) { r += g.d[y * g.w + x]; s[(y + 1) * W + x + 1] = s[y * W + x + 1] + r } } return s }
/** Divides by the light around each point, so a shadow or a bright patch no longer matters. */
export function evenLight(g: Gray, r: number): Gray {
  const s = sums(g), W = g.w + 1, o = new Uint8Array(g.w * g.h)
  for (let y = 0; y < g.h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(g.h, y + r + 1); for (let x = 0; x < g.w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(g.w, x + r + 1), m = (s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0]) / ((y1 - y0) * (x1 - x0)); o[y * g.w + x] = Math.min(255, (g.d[y * g.w + x] * 205) / Math.max(8, m)) } }
  return { w: g.w, h: g.h, d: o }
}
/** Stretches so the ink is black and the paper is white. */
export function stretch(g: Gray, low = 0.02, high = 0.55): Gray {
  const H = new Uint32Array(256); for (const v of g.d) H[v]++
  const at = (q: number) => { let a = 0, i = 0; while (i < 255 && (a += H[i]) < g.d.length * q) i++; return i }, lo = at(low), span = Math.max(24, at(high) - lo), o = new Uint8Array(g.d.length)
  for (let i = 0; i < o.length; i++) o[i] = Math.max(0, Math.min(255, ((g.d[i] - lo) * 255) / span)); return { ...g, d: o }
}
function soften({ w, h, d }: Gray): Gray { const o = new Uint8Array(d); for (let y = 1; y < h - 1; y++) for (let x = 1, p = y * w + 1; x < w - 1; x++, p++) o[p] = (4 * d[p] + 2 * (d[p - 1] + d[p + 1] + d[p - w] + d[p + w]) + d[p - w - 1] + d[p - w + 1] + d[p + w - 1] + d[p + w + 1]) >> 4; return { w, h, d: o } }
/** Ink in letter-sized pieces only. Sensor noise is smaller, and page edges, photographs and shadows are larger. */
function ink(g: Gray, r = 14, t = 158): Uint8Array {
  const { w, h } = g, e = evenLight(soften(g), r).d, o = new Uint8Array(e.length), stack = new Int32Array(e.length), max = Math.max(w, h) * 0.06
  for (let i = 0; i < o.length; i++) o[i] = e[i] < t ? 2 : 0
  for (let i = 0; i < o.length; i++) if (o[i] === 2) {
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; stack[n++] = i; o[i] = 1
    for (let k = 0; k < n; k++) { const p = stack[k], x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      if (x && o[p - 1] === 2) { o[p - 1] = 1; stack[n++] = p - 1 } if (x < w - 1 && o[p + 1] === 2) { o[p + 1] = 1; stack[n++] = p + 1 } if (y && o[p - w] === 2) { o[p - w] = 1; stack[n++] = p - w } if (y < h - 1 && o[p + w] === 2) { o[p + w] = 1; stack[n++] = p + w } }
    if (n < 9 || y1 - y0 > max || x1 - x0 > max * 2.5 || Math.max(y1 - y0, x1 - x0) < 4) for (let k = 0; k < n; k++) o[stack[k]] = 0
  }
  return o
}

/** How sharply ink separates into rows when read at this angle. Text rows line up only at the true tilt. */
function rowScore(pts: Int32Array, n: number, w: number, h: number, a: number): number {
  const t = Math.tan((a * Math.PI) / 180), off = Math.ceil(Math.abs(t) * w) + 1, bins = new Float64Array(h + 2 * off)
  for (let i = 0; i < n; i++) bins[Math.round(pts[2 * i + 1] - pts[2 * i] * t) + off]++
  let s = 0; for (let i = 1; i < bins.length; i++) { const d = bins[i] - bins[i - 1]; s += d * d } return s
}
export function tilt(g: Gray, range = 20, step = 1): { angle: number; score: number } {
  const b = ink(g), pts = new Int32Array(2 * b.length); let n = 0
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (b[y * g.w + x]) { pts[2 * n] = x; pts[2 * n + 1] = y; n++ }
  let best = { angle: 0, score: -1 }; const look = (a: number) => { const s = rowScore(pts, n, g.w, g.h, a); if (s > best.score) best = { angle: a, score: s } }
  for (let a = -range; a <= range; a += step) look(a)
  for (let st = step / 2; st > 0.05; st /= 2) { const c = best.angle; look(c - st); look(c + st) }
  return best
}
export interface Band { y0: number; y1: number; x0: number; x1: number; dense: number }
/** Rows of text, with how often each switches between ink and paper. Forty-four narrow characters in a row switch far more than any other line on a passport. */
export function bands(g: Gray): Band[] {
  const b = ink(g), sw = new Float64Array(g.h)
  for (let y = 0; y < g.h; y++) { let c = 0; for (let x = 1; x < g.w; x++) if (b[y * g.w + x] !== b[y * g.w + x - 1]) c++; sw[y] = c }
  const smooth = sw.map((_, y) => (sw[Math.max(0, y - 1)] + sw[y] + sw[Math.min(g.h - 1, y + 1)]) / 3), top = Math.max(...smooth), out: Band[] = []
  for (let y = 0; y < g.h; y++) {
    if (smooth[y] < top * 0.38) continue
    const y0 = y; let sum = 0; while (y < g.h && smooth[y] >= top * 0.38) sum += smooth[y++]
    if (y - y0 < 4) continue
    const col: number[] = []; for (let x = 0; x < g.w; x++) { let c = 0; for (let j = y0; j < y; j++) c += b[j * g.w + x]; if (c) col.push(x) }
    out.push({ y0, y1: y, x0: col[Math.floor(col.length * 0.004)] ?? 0, x1: col[Math.ceil(col.length * 0.996) - 1] ?? g.w, dense: sum / (y - y0) })
  }
  return out
}
export function toPng(g: Gray): Buffer {
  const c = createCanvas(g.w, g.h), q = c.getContext('2d'), i = q.createImageData(g.w, g.h)
  for (let k = 0, p = 0; k < g.d.length; k++, p += 4) { i.data[p] = i.data[p + 1] = i.data[p + 2] = g.d[k]; i.data[p + 3] = 255 }
  q.putImageData(i, 0, 0); return c.toBuffer('image/png')
}
