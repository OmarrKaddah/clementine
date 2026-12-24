import { PDFDocument, StandardFonts } from 'pdf-lib'
import { addDays } from '../src/domain/dates.ts'
import { classify, extract, type DocType } from '../src/domain/documents.ts'
import { readDocument } from '../src/infrastructure/documents.ts'
import { norm } from '../src/domain/text.ts'
import { rng } from './fuzz-portal.ts'

/** Paperwork the way it really looks: tables, booking e-mails, letters in sentences. Invented people, places and companies. npx tsx bench/paperwork.ts FROM TO [-v] */
type Cell = [x: number, text: string, size?: number]
type Row = Cell[]
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const PEOPLE = [['Amara Okafor', 'Ms'], ['Omar El Sayed', 'Mr'], ['Ingrid Lindqvist', 'Mrs'], ['Youssef Ben Ali', 'Mr'], ['Keiko Tanaka', 'Ms'], ['Rustam Ismailov', 'Mr']], JOBS = ['Pharmacist', 'Senior Accountant', 'Data Engineer', 'Primary School Teacher', 'Sales Manager', 'Site Supervisor'], FIRMS = ['Marina Pharmacy Ltd', 'Delta Glassworks S.A.E.', 'Northwind Logistics', 'Harbour Dental Clinic', 'Aster Software GmbH'], HOTELS = [['Hotel Aurora', '8 Via Garibaldi', 'Turin'], ['Pension Lindenhof', '14 Gartenstrasse', 'Bonn'], ['The Kestrel House', '22 Mill Lane', 'York'], ['Casa Miramar', '5 Calle del Sol', 'Cadiz']], INS = ['Meridian Mutual', 'Halcyon Travel Insurance', 'Northstar Assurance'], AIR = ['Aster Air', 'Meridian Airways', 'Blue Heron Airlines'], BANKS = ['First Harbour Bank', 'Delta National Bank', 'Banque du Littoral']
type Made = { type: DocType; name: string; rows: Row[]; truth: Record<string, string> }
export function paperwork(seed: number): Made[] {
  const r = rng(seed * 17 + 3), pick = <T>(a: T[]) => a[Math.floor(r() * a.length)], int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const [who, mr] = pick(PEOPLE), arrive = `2027-${String(int(2, 9)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`, leave = addDays(arrive, int(4, 20)), today = addDays(arrive, -int(25, 80))
  const D = (iso: string, f: number) => { const [y, m, d] = iso.split('-').map(Number), M = MON[m - 1], w = DAY[new Date(iso).getUTCDay()]; return [`${d} ${M} ${y}`, `${w.slice(0, 3)}, ${d} ${M.slice(0, 3)} ${y}`, `${M} ${d}, ${y}`, `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`, `${w}, ${M} ${d}, ${y}`, iso, `${String(d).padStart(2, '0')}${M.slice(0, 3).toUpperCase()}${y}`][f] }
  const f = int(0, 6), g = int(0, 4), L = 50, out: Made[] = []
  const [hotel, addr, city] = pick(HOTELS), hp = `+39 0115 55${int(10, 99)} ${int(100, 999)}`, ref = `${int(1000, 9999)}.${int(100, 999)}.${int(100, 999)}`
  const hv = int(0, 3); out.push({ type: 'hotel', name: `hotel${hv}`, truth: { 'stay.name': hotel, 'stay.address': addr, 'stay.city': city, 'stay.checkIn': arrive, 'stay.checkOut': leave }, rows: [
    [[[L, 'Your booking is confirmed', 20]], [[L, `Thanks, ${who.split(' ')[0]}! Your reservation at ${hotel} is confirmed.`]], [[L, hotel, 16]], [[L, `${addr}, 10122 ${city}, Italy`]], [[L, `Phone: ${hp}`]], [[L, 'Check-in'], [300, 'Check-out']], [[L, D(arrive, 1)], [300, D(leave, 1)]], [[L, 'from 15:00'], [300, 'until 11:00']], [[L, 'Your reservation'], [300, `${int(3, 9)} nights, 1 room`]], [[L, 'Guest name'], [300, who]], [[L, 'Total price'], [300, `EUR ${int(300, 1500)}.00`]]],
    [[[L, `${hotel}`, 18]], [[L, 'Booking Confirmation']], [[L, 'Booking number'], [250, ref]], [[L, 'Guest'], [250, `${mr}. ${who}`]], [[L, 'Hotel name'], [250, hotel]], [[L, 'Hotel address'], [250, addr]], [[L, 'City'], [250, city]], [[L, 'Arrival'], [250, D(arrive, f)]], [[L, 'Departure'], [250, D(leave, f)]], [[L, 'Room type'], [250, 'Double room, breakfast included']]],
    [[[L, 'RESERVATION VOUCHER', 18]], [[L, `Property: ${hotel}`]], [[L, `Address: ${addr}, ${city}`]], [[L, `Tel: ${hp}`]], [[L, `Check-in date: ${D(arrive, f)}`], [320, `Check-out date: ${D(leave, f)}`]], [[L, `Lead guest: ${who}`]], [[L, 'Payment status: Paid in full']]],
    [[[L, `Dear ${mr} ${who.split(' ').at(-1)},`]], [[L, `We are pleased to confirm your stay at ${hotel}, ${addr}, ${city},`]], [[L, `from ${D(arrive, 0)} to ${D(leave, 0)}, in a single room for one guest.`]], [[L, 'We look forward to welcoming you.']], [[L, 'Reservations desk']], [[L, hotel]]],
  ][hv] as Row[] })
  const firm = pick(FIRMS), job = pick(JOBS), since = `20${int(12, 24)}-0${int(1, 9)}-01`, pay = `${int(9, 40)},${int(1, 9)}00`, cur = pick(['EGP', 'EUR', 'USD']), ev = int(0, 2), wp = `+20 2 2${int(100, 999)} ${int(1000, 9999)}`
  out.push({ type: 'employment', name: `employment${ev}`, truth: { 'work.employer': firm, 'work.occupation': job }, rows: [
    [[[L, firm, 18]], [[L, `9 Broad Street, Cairo  |  Tel: ${wp}`]], [[L, D(today, g)]], [[L, 'TO WHOM IT MAY CONCERN']], [[L, `This is to certify that ${mr} ${who} has been employed by ${firm}`]], [[L, `as a ${job} since ${D(since, 0)}, on a permanent contract.`]], [[L, `The gross monthly salary is ${cur} ${pay}. Annual leave has been approved`]], [[L, `from ${D(arrive, 0)} to ${D(leave, 0)}.`]], [[L, 'Human Resources Manager']]],
    [[[L, 'EMPLOYMENT CERTIFICATE', 18]], [[L, 'Employee'], [230, who]], [[L, 'Position held'], [230, job]], [[L, 'Employer'], [230, firm]], [[L, 'Date of joining'], [230, D(since, f)]], [[L, 'Monthly salary'], [230, `${cur} ${pay}`]], [[L, 'Issued for visa purposes at the request of the employee.']]],
    [[[L, 'HR LETTER', 16]], [[L, `Date: ${D(today, g)}`]], [[L, `We hereby confirm that ${who} works at ${firm} in the position of ${job}.`]], [[L, `${mr} ${who.split(' ').at(-1)} joined the company on ${D(since, 0)} and earns ${pay} ${cur} per month.`]], [[L, 'This letter is issued upon request without any liability on the company.']]],
  ][ev] as Row[] })
  const ins = pick(INS), pol = `${pick(['TR', 'HX', 'NS'])}-${int(100000, 999999)}`, cov = pick(['30,000', '50,000', '100,000']), iv = int(0, 2), endc = addDays(leave, int(0, 15))
  out.push({ type: 'insurance', name: `insurance${iv}`, truth: { 'insurance.provider': ins, 'insurance.policy': pol, 'insurance.coverage': cov.replace(',', ''), 'insurance.from': arrive, 'insurance.to': endc }, rows: [
    [[[L, 'Certificate of Travel Insurance', 18]], [[L, 'Insurance company'], [260, ins]], [[L, 'Policy No.'], [260, pol]], [[L, 'Insured'], [260, who]], [[L, 'Valid from'], [260, D(arrive, f)]], [[L, 'Valid to'], [260, D(endc, f)]], [[L, 'Territory'], [260, 'Schengen area']], [[L, 'Benefits'], [260, 'Limit']], [[L, 'Medical expenses'], [260, `EUR ${cov}`]], [[L, 'Repatriation'], [260, `EUR ${cov}`]], [[L, 'Lost luggage'], [260, 'EUR 500']]],
    [[[L, ins, 20]], [[L, `Policy number: ${pol}`], [330, `Issue date: ${D(today, f)}`]], [[L, `Insured person: ${who}`]], [[L, `Period of insurance: ${D(arrive, 0)} - ${D(endc, 0)}`]], [[L, `Medical cover including hospitalisation and repatriation up to €${cov}`]], [[L, 'Deductible: none']]],
    [[[L, 'TRAVEL MEDICAL INSURANCE POLICY', 16]], [[L, `Insurer: ${ins}`]], [[L, 'Policy number'], [220, 'Start date'], [390, 'End date']], [[L, pol], [220, D(arrive, f)], [390, D(endc, f)]], [[L, `Insured: ${who}`]], [[L, `Sum insured: EUR ${cov}`]], [[L, 'Covers emergency medical treatment and repatriation in all Schengen states.']]],
  ][iv] as Row[] })
  const air = pick(AIR), fv = int(0, 2), n1 = `AS${int(100, 999)}`, n2 = `AS${int(100, 999)}`
  out.push({ type: 'flight', name: `flight${fv}`, truth: { 'trip.arrival': arrive, 'trip.departure': leave }, rows: [
    [[[L, 'Electronic ticket receipt', 18]], [[L, `Passenger: ${who}`], [330, `Booking reference: ${pol.slice(3)}`]], [[L, 'Flight'], [130, 'From'], [230, 'To'], [330, 'Departure'], [460, 'Arrival']], [[L, n1], [130, 'Cairo'], [230, city], [330, `${D(arrive, 6)} 08:15`], [460, `${D(arrive, 6)} 12:05`]], [[L, n2], [130, city], [230, 'Cairo'], [330, `${D(leave, 6)} 13:30`], [460, `${D(leave, 6)} 18:40`]], [[L, `Issued by ${air} on ${D(today, 0)}`]]],
    [[[L, `${air} booking confirmation`, 18]], [[L, `Passenger name: ${who}`]], [[L, `Outbound flight ${n1}: ${D(arrive, 1)}, Cairo (CAI) 08:15 - ${city} 12:05`]], [[L, `Return flight ${n2}: ${D(leave, 1)}, ${city} 13:30 - Cairo (CAI) 18:40`]], [[L, 'Airline e-ticket. Please arrive 3 hours before departure.']]],
    [[[L, 'TRAVEL ITINERARY', 18]], [[L, `Passenger  ${who.toUpperCase()}`]], [[L, 'Outbound'], [200, D(arrive, f)]], [[L, 'Inbound'], [200, D(leave, f)]], [[L, 'Airline'], [200, air]], [[L, `Ticket issued: ${D(today, f)}`]], [[L, 'Boarding closes 20 minutes before departure. Booking reference QX7P2M']]],
  ][fv] as Row[] })
  const bank = pick(BANKS), open = int(2000, 9000), close = int(2000, 9000), bv = int(0, 2), m2 = (x: number) => `${x.toLocaleString('en-US')}.${int(10, 99)}`, cl = m2(close), end = addDays(today, -3)
  out.push({ type: 'bank', name: `bank${bv}`, truth: { 'funding.balance': cl.replace(',', ''), 'funding.statementDate': end }, rows: [
    [[[L, bank, 18]], [[L, 'Account statement']], [[L, 'Account holder'], [230, who]], [[L, 'Statement period'], [230, `${D(addDays(end, -90), 0)} - ${D(end, 0)}`]], [[L, 'Opening balance'], [430, m2(open)]], [[L, 'Date'], [130, 'Description'], [330, 'Debit'], [430, 'Credit'], [500, 'Balance']], [[L, D(addDays(end, -40), 3)], [130, 'Salary'], [430, '2,400.00'], [500, m2(open + 2400)]], [[L, D(addDays(end, -20), 3)], [130, 'Card payment'], [330, '85.20'], [500, m2(open + 2300)]], [[L, 'Closing balance'], [500, cl]]],
    [[[L, 'STATEMENT OF ACCOUNT', 16]], [[L, `Customer name: ${who}`]], [[L, `Statement date: ${D(end, f)}`]], [[L, 'IBAN: XX00 0000 0000 0000']], [[L, 'Transactions: debit and credit entries for three months']], [[L, `Closing balance: ${cur} ${cl}`]]],
    [[[L, bank, 18]], [[L, 'Bank certificate']], [[L, `As of ${D(end, 0)}`]], [[L, `We certify that ${mr} ${who} holds a current account with our bank,`]], [[L, `with an available balance of ${cur} ${cl} on the date above.`]], [[L, 'Account number ending 4417. Credit and debit statement attached.']]],
  ][bv] as Row[] })
  return out
}
async function pdf(rows: Row[]) { const p = await PDFDocument.create(), g = p.addPage([595, 842]), f = await p.embedFont(StandardFonts.Helvetica); let y = 780; for (const r of rows) { for (const [x, t, s] of r) g.drawText(t, { x, y, size: s ?? 10.5, font: f }); y -= (r[0][2] ?? 10.5) + 14 } return Buffer.from(await p.save()) }
if (process.argv[1]?.endsWith('paperwork.ts')) {
  const [from, to] = [+(process.argv[2] ?? 1), +(process.argv[3] ?? 40)], v = process.argv.includes('-v'), T: Record<string, { n: number; ok: number; miss: number; wrong: number; type: number }> = {}, seen = new Set<string>()
  for (let s = from; s <= to; s++) for (const d of paperwork(s)) {
    const read = await readDocument(await pdf(d.rows)), kind = classify(read.text), facts = extract(read.text, kind, { id: 'x', name: 'x' }, new Date('2026-12-23')).facts, t = (T[d.type] ??= { n: 0, ok: 0, miss: 0, wrong: 0, type: 0 }); if (kind !== d.type) { t.type++; if (v && !seen.has(d.name + 'k')) { seen.add(d.name + 'k'); console.log(`  ${s} ${d.name} taken for ${kind}`) } }
    for (const [k, w] of Object.entries(d.truth)) { t.n++; const f = facts.find((x) => x.key === k), a = f ? String(f.value) : '', same = /balance|coverage/.test(k) ? a.replace(/[^\d.]/g, '').replace(/\.00$/, '') === w : norm(a) === norm(w); if (f && same) t.ok++; else { if (f) t.wrong++; else t.miss++; const id = `${d.name}|${k}|${f ? 1 : 0}`; if (v && !seen.has(id)) { seen.add(id); console.log(`  ${s} ${d.name} ${k}: ${f ? `"${a}"` : 'missed'}, should be "${w}"`) } } }
  }
  let ok = 0, n = 0, wr = 0; for (const [k, t] of Object.entries(T)) { ok += t.ok; n += t.n; wr += t.wrong; console.log(`${k.padEnd(11)} ${t.ok}/${t.n} right, ${t.wrong} wrong, ${t.miss} missed, ${t.type} taken for another kind`) } console.log(`total ${ok}/${n} right, ${wr} wrong`)
}
