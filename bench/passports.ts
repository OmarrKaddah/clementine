import { GlobalFonts, createCanvas, loadImage, type Canvas } from '@napi-rs/canvas'
import { formatMrz } from '../src/domain/mrz.ts'
import { rng } from './fuzz-portal.ts'

/** Specimen passports from invented people, photographed badly. Needs the OCR-B font (Debian: fonts-ocr-b); falls back to a plain monospace. */
for (const f of ['/usr/share/fonts/opentype/ocr-b/OCRB.otf', process.env.OCRB ?? '']) try { if (f) GlobalFonts.registerFromPath(f, 'Passport Lines') } catch { /* not installed */ }
const MRZ_FONT = ['Passport Lines', 'OCR-B', 'OCRB', 'OCR B', 'OCR-B 10 BT'].find((f) => GlobalFonts.has(f)) ?? GlobalFonts.families.map((f) => f.family).find((f) => /ocr.?b/i.test(f)) ?? 'monospace'
export const fontUsed = MRZ_FONT
const SUR = ['OKAFOR', 'EL SAYED', 'LINDQVIST', 'DE LA CRUZ', 'NGUYEN', 'O CONNOR', 'KOWALSKA', 'BEN YOUSSEF', 'FERNANDES', 'ISMAILOV', 'TANAKA', 'BOUCHARD'], GIV = ['AMARA LUCY', 'OMAR', 'INGRID', 'MARIA JOSE', 'VAN ANH', 'SIOBHAN', 'ZOFIA ANNA', 'YOUSSEF ALI', 'BIANCA', 'RUSTAM', 'KEIKO', 'LUC']
const CC: [string, string][] = [['NGA', 'NIGERIAN'], ['EGY', 'EGYPTIAN'], ['SWE', 'SWEDISH'], ['PHL', 'FILIPINO'], ['VNM', 'VIETNAMESE'], ['IRL', 'IRISH'], ['POL', 'POLISH'], ['TUN', 'TUNISIAN'], ['BRA', 'BRAZILIAN'], ['UZB', 'UZBEK'], ['JPN', 'JAPANESE'], ['CAN', 'CANADIAN']]
export type Damage = 'clean' | 'tilt' | 'blur' | 'glare' | 'dark' | 'perspective' | 'small' | 'jpeg' | 'sideways' | 'desk' | 'phone'
export const DAMAGES: Damage[] = ['clean', 'tilt', 'blur', 'glare', 'dark', 'perspective', 'small', 'jpeg', 'sideways', 'desk', 'phone']
const p2 = (n: number) => String(n).padStart(2, '0'), MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Maps the page onto four corners, sampling bilinearly. */
function warp(src: Canvas, W: number, H: number, q: number[][], bg: [number, number, number]) {
  const w = src.width, h = src.height, S = src.getContext('2d').getImageData(0, 0, w, h).data, out = createCanvas(W, H), g = out.getContext('2d'), D = g.createImageData(W, H), d = D.data
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1
  const G = (sx * dy2 - dx2 * sy) / den, K = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + G * x1, b = x3 - x0 + K * x3, c = x0, e = y1 - y0 + G * y1, f = y3 - y0 + K * y3, i0 = y0
  const A = f - i0 * K, B = c * K - b, C = b * i0 - c * f, D1 = i0 * G - e, E = a - c * G, F = c * e - a * i0, G1 = e * K - f * G, H1 = b * G - a * K, I = a * f - b * e
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = G1 * x + H1 * y + I, u = ((A * x + B * y + C) / z) * (w - 1), v = ((D1 * x + E * y + F) / z) * (h - 1), o = (y * W + x) * 4
    if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) { const n = ((x * 7 + y * 13) % 11) - 5; d[o] = bg[0] + n; d[o + 1] = bg[1] + n; d[o + 2] = bg[2] + n; d[o + 3] = 255; continue }
    const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, p = (vi * w + ui) * 4
    for (let k = 0; k < 3; k++) d[o + k] = (S[p + k] * (1 - fu) + S[p + 4 + k] * fu) * (1 - fv) + (S[p + w * 4 + k] * (1 - fu) + S[p + w * 4 + 4 + k] * fu) * fv
    d[o + 3] = 255
  }
  g.putImageData(D, 0, 0); return out
}
export async function passport(seed: number, damage: Damage) {
  const r = rng(seed * 31 + 7), int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), i = int(0, 11), [cc, nat] = CC[i], surname = SUR[i], givenNames = GIV[i], sex = r() < 0.5 ? 'female' : 'male'
  const number = 'ABCDEGHKLMNPRTUX'[int(0, 15)] + String(int(1e7, 99999999)), date = (y: number) => `${y}-${p2(int(1, 12))}-${p2(int(1, 28))}`, dateOfBirth = date(int(1950, 2005)), expiryDate = date(int(2028, 2035))
  const show = (s: string) => `${s.slice(8)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`
  let c = createCanvas(1500, 1050), g = c.getContext('2d')
  g.fillStyle = `rgb(${int(225, 245)},${int(228, 246)},${int(222, 245)})`; g.fillRect(0, 0, 1500, 1050)
  g.strokeStyle = 'rgba(120,150,170,.28)'; g.lineWidth = 2; for (let k = 0; k < 40; k++) { g.beginPath(); for (let x = 0; x <= 1500; x += 25) g.lineTo(x, 26 * k + 14 * Math.sin(x / 60 + k)); g.stroke() }
  g.fillStyle = '#9aa8a2'; g.fillRect(60, 170, 370, 480); g.fillStyle = '#6d7b75'; g.beginPath(); g.arc(245, 350, 90, 0, 7); g.fill()
  g.fillStyle = '#23303a'; g.font = 'bold 34px "Liberation Sans"'; g.fillText('SPECIMEN  PASSPORT', 60, 90)
  const rows: [string, string, number, number][] = [['Surname', surname, 480, 190], ['Given names', givenNames, 480, 290], ['Nationality', nat, 480, 390], ['Date of birth', show(dateOfBirth), 480, 490], ['Passport No.', number, 1050, 190], ['Date of expiry', show(expiryDate), 1050, 490]]
  for (const [k, v, x, y] of rows) { g.fillStyle = '#5a6a74'; g.font = '20px "Liberation Sans"'; g.fillText(k, x, y); g.fillStyle = '#1b1b1b'; g.font = 'bold 30px "Liberation Sans"'; g.fillText(v, x, y + 36) }
  const lines = formatMrz({ country: cc, nationality: cc, surname, givenNames, number, dateOfBirth, sex, expiryDate }); g.fillStyle = 'rgba(250,250,250,.75)'; g.fillRect(0, 840, 1500, 210)
  g.font = `40px "${MRZ_FONT}"`; g.font = `${(40 * 1390) / g.measureText(lines[0]).width}px "${MRZ_FONT}"`; g.fillStyle = '#161616'; g.fillText(lines[0], 55, 915); g.fillText(lines[1], 55, 985)
  const has = (...d: Damage[]) => d.includes(damage), phone = damage === 'phone'
  const jitter = (n: number) => (r() - 0.5) * 2 * n
  if (has('tilt', 'perspective', 'desk') || phone) {
    const W = damage === 'desk' || phone ? 2000 : 1700, H = damage === 'desk' || phone ? 1500 : 1300, ang = has('tilt') || damage === 'desk' ? jitter(12) : phone ? jitter(6) : jitter(2), a = (ang * Math.PI) / 180, k = (damage === 'desk' ? 0.78 : phone ? 0.95 : 0.92) + jitter(0.04), cx = W / 2 + jitter(40), cy = H / 2 + jitter(40), pr = has('perspective') ? 90 : phone ? 40 : 0
    const q = [[-750, -525], [750, -525], [750, 525], [-750, 525]].map(([x, y]) => [cx + k * (x * Math.cos(a) - y * Math.sin(a)) + jitter(pr), cy + k * (x * Math.sin(a) + y * Math.cos(a)) + jitter(pr)])
    c = warp(c, W, H, q, [int(60, 150), int(50, 120), int(40, 100)])
  }
  if (has('sideways')) { const o = createCanvas(c.height, c.width), q = o.getContext('2d'); if (r() < 0.34) { o.width = c.width; o.height = c.height; q.translate(c.width, c.height); q.rotate(Math.PI) } else if (r() < 0.5) { q.translate(c.height, 0); q.rotate(Math.PI / 2) } else { q.translate(0, c.width); q.rotate(-Math.PI / 2) } q.drawImage(c, 0, 0); c = o }
  if (has('small')) { const o = createCanvas(760, Math.round((760 * c.height) / c.width)); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); c = o }
  if (has('blur') || phone) { const o = createCanvas(c.width, c.height), q = o.getContext('2d'); q.filter = `blur(${has('blur') ? 1.6 + r() * 1.4 : 0.8 + r() * 0.8}px)`; q.drawImage(c, 0, 0); c = o }
  g = c.getContext('2d')
  if (has('dark') || phone) { const v = g.createLinearGradient(0, 0, c.width * (r() < 0.5 ? 1 : 0.2), c.height); v.addColorStop(0, 'rgba(0,0,0,.05)'); v.addColorStop(1, `rgba(0,0,0,${has('dark') ? 0.72 : 0.45})`); g.fillStyle = v; g.fillRect(0, 0, c.width, c.height) }
  if (has('glare') || phone) { const x = c.width * (0.2 + 0.6 * r()), y = c.height * (0.55 + 0.35 * r()), R = has('glare') ? 260 : 170, v = g.createRadialGradient(x, y, 10, x, y, R); v.addColorStop(0, `rgba(255,255,255,${has('glare') ? 0.82 : 0.6})`); v.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = v; g.fillRect(0, 0, c.width, c.height) }
  if (has('dark') || phone) { const D = g.getImageData(0, 0, c.width, c.height), d = D.data; for (let k = 0; k < d.length; k += 4) { const n = (r() + r() - 1) * (has('dark') ? 34 : 20); d[k] += n; d[k + 1] += n; d[k + 2] += n } g.putImageData(D, 0, 0) }
  const jpeg = has('jpeg') || phone, data = jpeg ? c.toBuffer('image/jpeg', has('jpeg') ? 22 : 62) : c.toBuffer('image/png')
  return { data, mime: jpeg ? 'image/jpeg' : 'image/png', truth: { 'passport.number': number, 'identity.dateOfBirth': dateOfBirth, 'passport.expiryDate': expiryDate, 'identity.surname': surname, 'identity.givenNames': givenNames, 'identity.nationality': cc, 'identity.sex': sex } as Record<string, string> }
}
