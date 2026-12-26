import { GlobalFonts, createCanvas } from '@napi-rs/canvas'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { addDays, addMonths } from '../src/domain/dates.ts'
import { formatMrz } from '../src/domain/mrz.ts'

const fonts = join(dirname(fileURLToPath(import.meta.url)), 'fonts')
GlobalFonts.registerFromPath(join(fonts, 'DejaVuSans.ttf'), 'Demo Sans')
GlobalFonts.registerFromPath(join(fonts, 'DejaVuSansMono.ttf'), 'Demo Mono')

/** A made-up traveller from Utopia, the placeholder state ICAO uses for specimen passports. */
export function persona(today = new Date().toISOString().slice(0, 10)) {
  const arrival = addDays(today, 62), departure = addDays(arrival, 9)
  return {
    surname: 'LINDEN', givenNames: 'MARA ELISE', dateOfBirth: '1994-08-12', placeOfBirth: 'PORT ELIN', number: 'U48213906', issue: addMonths(today, -26), expiry: addMonths(today, 94), authority: 'MOI PORT ELIN',
    arrival, departure, checkOut: addDays(departure, -1), today,
    answers: { 'identity.maritalStatus': 'single', 'contact.addressLine': '14 Harbour Street', 'contact.city': 'Port Elin', 'contact.postalCode': '4417', 'contact.country': 'UTO', 'contact.email': 'mara.linden@example.com', 'contact.phone': '+999 55 010 4417', 'identity.countryOfBirth': 'UTO', 'trip.purpose': 'tourism', 'trip.entries': 'single', 'funding.payer': 'self', 'history.refused': 'no' } as Record<string, string>,
  }
}
const long = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(iso))

async function letter(title: string, sub: string, rows: [string, string][], tail: string[] = []) {
  const pdf = await PDFDocument.create(), p = pdf.addPage([595, 842]), r = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold)
  p.drawText(title, { x: 56, y: 770, size: 20, font: b }); p.drawText(sub, { x: 56, y: 748, size: 10, font: r, color: rgb(0.35, 0.35, 0.35) })
  let y = 706
  for (const [k, v] of rows) { p.drawText(`${k}:`, { x: 56, y, size: 11, font: b }); p.drawText(v, { x: 230, y, size: 11, font: r }); y -= 24 }
  y -= 14; for (const t of tail) { p.drawText(t, { x: 56, y, size: 10, font: r }); y -= 16 }
  p.drawText('Specimen for the Norvania practice portal. Not a real document.', { x: 56, y: 48, size: 9, font: r, color: rgb(0.5, 0.5, 0.5) })
  return Buffer.from(await pdf.save())
}
export async function demoDocuments(today?: string) {
  const p = persona(today), full = 'Mara Elise Linden'
  const c = createCanvas(1250, 880), g = c.getContext('2d')
  g.fillStyle = '#f4f6f3'; g.fillRect(0, 0, 1250, 880); g.fillStyle = '#1d1d1b'
  g.font = 'bold 30px "Demo Sans"'; g.fillText('UTOPIA   PASSPORT', 60, 70); g.fillStyle = '#b3261e'; g.fillText('SPECIMEN', 980, 70); g.fillStyle = '#c9d2cc'; g.fillRect(60, 120, 330, 420)
  g.fillStyle = '#8b9a91'; g.beginPath(); g.arc(225, 280, 75, 0, 7); g.fill(); g.beginPath(); g.ellipse(225, 500, 130, 110, 0, Math.PI, 0); g.fill()
  const rows: [string, string, number, number][] = [['Surname', p.surname, 440, 140], ['Given names', p.givenNames, 440, 220], ['Nationality', 'UTOPIAN', 440, 300], ['Date of birth', long(p.dateOfBirth).toUpperCase(), 440, 380], ['Place of birth', p.placeOfBirth, 840, 380], ['Date of issue', long(p.issue).toUpperCase(), 440, 460], ['Date of expiry', long(p.expiry).toUpperCase(), 840, 460], ['Authority', p.authority, 440, 540], ['Passport No.', p.number, 840, 140]]
  for (const [k, v, x, y] of rows) { g.fillStyle = '#4c5a52'; g.font = '19px "Demo Sans"'; g.fillText(k + ':', x, y); g.fillStyle = '#1d1d1b'; g.font = 'bold 26px "Demo Sans"'; g.fillText(v, x + (k.length > 12 ? 150 : 135), y) }
  g.font = 'bold 40px "Demo Mono"'
  const mrz = formatMrz({ country: 'UTO', nationality: 'UTO', surname: p.surname, givenNames: p.givenNames, number: p.number, dateOfBirth: p.dateOfBirth, sex: 'female', expiryDate: p.expiry })
  const w = g.measureText(mrz[0]).width, k = 1130 / w; g.font = `bold ${Math.floor(40 * k)}px "Demo Mono"`
  g.fillStyle = '#111'; g.fillText(mrz[0], 60, 770); g.fillText(mrz[1], 60, 830)
  const ph = createCanvas(620, 797), q = ph.getContext('2d'); q.fillStyle = '#e8ecef'; q.fillRect(0, 0, 620, 797); q.fillStyle = '#93a19b'; q.beginPath(); q.ellipse(310, 320, 130, 165, 0, 0, 7); q.fill(); q.beginPath(); q.ellipse(310, 800, 250, 240, 0, Math.PI, 0); q.fill()
  const pdf = 'application/pdf'
  return [
    { name: 'passport.png', mime: 'image/png', data: c.toBuffer('image/png') },
    { name: 'photo.png', mime: 'image/png', data: ph.toBuffer('image/png') },
    { name: 'insurance.pdf', mime: pdf, data: await letter('Travel insurance certificate', 'Meridian Mutual', [['Insurer', 'Meridian Mutual'], ['Policy number', 'MM-2204-7716'], ['Insured person', full], ['Medical expenses cover', '€50,000'], ['Cover starts', long(p.arrival)], ['Cover ends', long(addDays(p.departure, 2))]], ['Includes emergency care, hospitalisation and repatriation.']) },
    { name: 'bank-statement.pdf', mime: pdf, data: await letter('Account statement', 'First Bank of Utopia', [['Account holder', full], ['Statement date', long(addDays(p.today, -4))], ['Closing balance', '8,412.50 EUR']], ['Debit and credit transactions for the last three months follow.']) },
    { name: 'hotel.pdf', mime: pdf, data: await letter('Hotel booking confirmation', 'Reservation 88140', [['Hotel', 'Hotel Fjordlys'], ['Address', '3 Bryggegata'], ['City', 'Nordhavn'], ['Phone', '+998 21 440 118'], ['Guest name', full], ['Check-in', long(p.arrival)], ['Check-out', long(p.checkOut)]], ['One single room.']) },
    { name: 'flight.pdf', mime: pdf, data: await letter('Flight reservation', 'Booking reference QX7P2M', [['Passenger', full], ['Outbound', long(p.arrival)], ['Return', long(p.departure)], ['Airline', 'Utopian Airways']], ['Departs Port Elin. Arrives Nordhavn.']) },
    { name: 'employment-letter.pdf', mime: pdf, data: await letter('To whom it may concern', 'Human Resources, Elin Harbour Works', [['Employee name', full], ['Position', 'Engineer'], ['Company name', 'Elin Harbour Works'], ['Employed since', long('2019-03-04')], ['Monthly salary', '2,150 EUR'], ['Telephone', '+999 55 010 2000']], ['We certify that the employee has approved annual leave for the travel dates.']) },
  ]
}
