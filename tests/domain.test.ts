import { describe, expect, it } from 'vitest'
import { checkDigit, formatMrz, parseMrz } from '../src/domain/mrz.ts'
import { addMonths, detectFormat, formatDate, parseDate } from '../src/domain/dates.ts'
import { countryCode } from '../src/domain/countries.ts'
import { addFact, conflicts, emptySheet, removeDocumentFacts, withDerived, type Fact } from '../src/domain/facts.ts'
import { extract, ground, classify } from '../src/domain/documents.ts'
import { audit, parseMoney, sameName } from '../src/domain/audit.ts'
import { buttonRole } from '../src/application/runner.ts'
import { mapField } from '../src/domain/lexicon.ts'
import { DEV, HELD, HELD2, HELD3, toField } from '../bench/labels.ts'
import { extractJson } from '../src/infrastructure/llm.ts'
import { Vault } from '../src/infrastructure/vault.ts'
import { PackSchema } from '../src/domain/packs.ts'
import { readFileSync } from 'node:fs'
import { tmp } from './helpers.ts'

const NOW = new Date('2026-12-23T00:00Z')
// The specimen printed in ICAO Doc 9303 part 4.
const ICAO = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10'
const doc = (key: string, value: Fact['value'], docId: string, status: Fact['status'] = 'read'): Fact => ({ key, value, status, at: '', source: { kind: 'document', docId, docName: docId, quote: '' } })

describe('machine readable zone', () => {
  it('reads the ICAO specimen with every check digit', () => {
    expect(parseMrz(ICAO, NOW)).toMatchObject({ surname: 'ERIKSSON', givenNames: 'ANNA MARIA', number: 'L898902C3', nationality: 'UTO', dateOfBirth: '1974-08-12', sex: 'female', expiryDate: '2012-04-15', valid: true, checks: { composite: true } })
  })
  it('repairs a single look-alike when the check digit proves it', () => { expect(parseMrz(ICAO.replace('L898902C3', 'L8989O2C3'), NOW)).toMatchObject({ number: 'L898902C3', valid: true }) })
  it('reports a wrong digit instead of hiding it', () => { expect(parseMrz(ICAO.replace('7408122', '7408132'), NOW)?.checks.dateOfBirth).toBe(false) })
  it('writes what it reads', () => {
    const l = formatMrz({ country: 'UTO', nationality: 'UTO', surname: 'Van Der Berg', givenNames: 'Jan', number: 'AB12345', dateOfBirth: '2001-02-03', sex: 'male', expiryDate: '2031-02-03' })
    expect(l.map((x) => x.length)).toEqual([44, 44]); expect(parseMrz(l.join('\n'), NOW)).toMatchObject({ surname: 'VAN DER BERG', number: 'AB12345', valid: true })
  })
  it('matches the published check digit example', () => { expect(checkDigit('520727')).toBe(3) })
})

describe('dates and countries', () => {
  it('flags an ambiguous date', () => { expect(parseDate('03/04/2027')).toEqual({ iso: '2027-04-03', ambiguous: true }); expect(parseDate('23/04/2027')?.ambiguous).toBe(false) })
  it('rejects impossible dates', () => { expect(parseDate('31/02/2027')).toBeNull(); expect(parseDate('2027-02-30')).toBeNull() })
  it.each([['(dd.mm.yyyy)', 'DD.MM.YYYY'], ['(TT.MM.JJJJ)', 'DD.MM.YYYY'], ['DD-MMM-YYYY', 'DD-MMM-YYYY'], ['mm/dd/yyyy', 'MM/DD/YYYY'], ['YYYY-MM-DD', 'YYYY-MM-DD'], ['Date of birth', null]])('finds the format in %s', (h, f) => { expect(detectFormat(h)).toBe(f) })
  it('formats', () => { expect(formatDate('2027-03-04', 'DD-MMM-YYYY')).toBe('04-MAR-2027') })
  it('clamps month ends', () => { expect(addMonths('2026-11-30', 3)).toBe('2027-02-28') })
  it.each([['Ägypten', 'EGY'], ['Egyptian', 'EGY'], ['Korea, Republic of', 'KOR'], ["Korea, Democratic People's Republic of", 'PRK'], ['Türkiye', 'TUR'], ['Niger', 'NER'], ['Nigeria', 'NGA'], ['Royaume-Uni', 'GBR'], ['EGY', 'EGY'], ['Atlantis', null]])('knows %s', (n, c) => { expect(countryCode(n)).toBe(c) })
})

describe('facts', () => {
  it('surfaces documents that disagree, and lets the applicant settle it', () => {
    let s = addFact(addFact(emptySheet(), doc('trip.arrival', '2027-02-01', 'a')), doc('trip.arrival', '2027-02-03', 'b'))
    expect(conflicts(s)).toHaveLength(1)
    s = addFact(s, { key: 'trip.arrival', value: '2027-02-01', source: { kind: 'user' }, status: 'verified', at: '' }); expect(conflicts(s)).toHaveLength(0)
  })
  it('never takes legal history from a document', () => { expect(addFact(emptySheet(), doc('history.refused', false, 'a')).facts).toEqual({}) })
  it('forgets a document completely', () => { expect(removeDocumentFacts(addFact(emptySheet(), doc('passport.number', 'X', 'a')), 'a').facts).toEqual({}) })
  it('a proved value outranks a plain read', () => { expect(addFact(addFact(emptySheet(), doc('passport.number', 'A1', 'a', 'verified')), doc('passport.number', 'A7', 'b')).facts['passport.number'].value).toBe('A1') })
  it('derives trip length inclusively', () => { expect(withDerived(addFact(addFact(emptySheet(), doc('trip.arrival', '2027-02-01', 'a')), doc('trip.departure', '2027-02-10', 'a')))['trip.days'].value).toBe(10) })
})

describe('documents', () => {
  it('drops model output that is not in the document', () => {
    const text = 'Policy MM-22 covers EUR 50,000 from 1 March 2027.'
    const g = ground([{ key: 'insurance.from', value: '2027-03-01', quote: 'from 1 March 2027' }, { key: 'insurance.coverage', value: 'EUR 90,000', quote: 'covers EUR 50,000' }, { key: 'insurance.policy', value: 'MM-22', quote: 'policy number MM-22' }, { key: 'passport.number', value: 'MM-22', quote: 'Policy MM-22' }], text, 'insurance', { id: 'd', name: 'd' })
    expect(g.facts.map((f) => f.key)).toEqual(['insurance.from']); expect(g.dropped).toBe(3)
  })
  it('does not read a heading as a label', () => { expect(extract('Hotel booking confirmation\nReservation 88140\nHotel: Fjordlys', 'hotel', { id: 'd', name: 'd' }).facts.find((f) => f.key === 'stay.name')?.value).toBe('Fjordlys') })
  it('calls a value proved only when the check digit fits and the page prints the same', () => {
    const status = (t: string, k: string) => extract(t, 'passport', { id: 'd', name: 'd' }, NOW).facts.find((x) => x.key === k)?.status
    expect(status(ICAO, 'passport.number')).toBe('read')
    expect(status(`Passport No.: L898902C3\nBorn 12 AUG 1974\n${ICAO}`, 'passport.number')).toBe('verified')
    expect(status(`Passport No.: L898902C3\nBorn 12 AUG 1974\n${ICAO}`, 'identity.dateOfBirth')).toBe('verified')
    expect(status(`Passport No.: L898902C3\n${ICAO}`, 'identity.surname')).toBe('read')
  })
  it('settles G against 6 from the printed number, since the check digit cannot', () => {
    const line = (n: string) => { const [a, b] = formatMrz({ country: 'UTO', nationality: 'UTO', surname: 'LINDEN', givenNames: 'MARA', number: n, dateOfBirth: '1994-08-12', sex: 'female', expiryDate: '2034-10-23' }); return `${a}\n${b}` }
    expect(checkDigit('U4821390G')).toBe(checkDigit('U48213906'))
    const e = extract(`Passport No.: U48213906\n${line('U4821390G')}`, 'passport', { id: 'd', name: 'd' }, NOW).facts.find((x) => x.key === 'passport.number')
    expect(e?.value).toBe('U48213906'); expect(e?.status).toBe('verified')
    const mixed = extract(`Passport No.: C6TX00T47\n${line('CGTX00T47')}`, 'passport', { id: 'd', name: 'd' }, NOW)
    expect(mixed.facts.find((x) => x.key === 'passport.number')?.status).toBe('read'); expect(mixed.notes.join()).toMatch(/Check it/)
  })
  it('ignores a stray character in front of the second line', () => { const [a, b] = ICAO.split('\n'); expect(parseMrz(`${a}\n0${b}`, NOW)?.valid).toBe(true) })
  it('never takes a neighbouring label for a value', () => { const e = extract(`Surname\tPassport No.\nERIKSSON\tL898902C3\n${ICAO}`, 'passport', { id: 'd', name: 'd' }, NOW); expect(e.facts.find((x) => x.key === 'identity.surname')?.value).toBe('ERIKSSON') })
  it('treats a value printed twice as proved, even with the next label run into it', () => { const e = extract(`Surname: ERIKSSON Passport No,. L898902C3\n${ICAO}`, 'passport', { id: 'd', name: 'd' }, NOW); expect(e.facts.find((x) => x.key === 'identity.surname')?.status).toBe('verified'); expect(e.notes.filter((n) => /in another/.test(n))).toEqual([]) })
  it('classifies', () => { expect(classify(ICAO)).toBe('passport'); expect(classify('Account statement\nClosing balance 20\nDebit Credit transactions\nIBAN 1')).toBe('bank') })
})

describe('audit', () => {
  const pack = PackSchema.parse(JSON.parse(readFileSync(new URL('../packs/schengen.json', import.meta.url), 'utf8')))
  const user = (o: Record<string, Fact['value']>) => Object.entries(o).reduce((s, [key, value]) => addFact(s, { key, value, source: { kind: 'user' }, status: 'verified', at: '' }), emptySheet())
  const level = (o: Record<string, Fact['value']>, id: string) => audit(pack, user(o), [], '2026-12-23').find((f) => f.id === id)?.level
  it('passport must outlast the trip by three months, to the day', () => {
    expect(level({ 'trip.departure': '2027-03-04', 'passport.expiryDate': '2027-06-04' }, 'passport-valid-after')).toBe('pass')
    expect(level({ 'trip.departure': '2027-03-04', 'passport.expiryDate': '2027-06-03' }, 'passport-valid-after')).toBe('blocker')
  })
  it('application window', () => { expect(level({ 'trip.arrival': '2027-01-02' }, 'apply-window')).toBe('blocker'); expect(level({ 'trip.arrival': '2027-01-07' }, 'apply-window')).toBe('pass'); expect(level({ 'trip.arrival': '2027-08-01' }, 'apply-window')).toBe('warning') })
  it('insurance in another currency is a question, not a pass', () => { expect(level({ 'insurance.coverage': 'USD 50,000' }, 'insurance-minimum')).toBe('warning'); expect(level({ 'insurance.coverage': '€29,999' }, 'insurance-minimum')).toBe('blocker') })
  it.each([['€30,000', 30000], ['30.000 EUR', 30000], ['EUR 1,234.50', 1234.5], ['50 000 €', 50000], ['8412.5 EUR', 8412.5]])('reads %s', (s, n) => { expect(parseMoney(s)?.amount).toBe(n) })
  it('names', () => { expect(sameName('Mrs Mara Linden', 'MARA ELISE LINDEN')).toBe(true); expect(sameName('Mara Lindon', 'MARA ELISE LINDEN')).toBe(false); expect(sameName('Linden', 'MARA LINDEN')).toBe(false) })
})

describe('buttons', () => {
  it.each([['Continue', 'advance'], ['Save and continue', 'advance'], ['Weiter', 'advance'], ['Submit application', 'commit'], ['Sign and submit', 'commit'], ['Confirm appointment', 'commit'], ['Continue to payment', 'pay'], ['Pay now', 'pay'], ['New application', 'none'], ['Delete', 'none'], ['Back', 'none'], ['Proceed and submit', 'commit'], ['Launch assistant', 'none'], ['Agree', 'none']])('%s is %s', (t, r) => { expect(buttonRole(t)).toBe(r) })
})

describe('field matching', () => {
  const rows = [...DEV, ...HELD, ...HELD2, ...HELD3]
  it('never matches a real-form label to the wrong fact', () => { expect(rows.map((r) => [r[2], mapField(toField(r)).key, r[4]]).filter(([, got, want]) => got !== null && got !== want)).toEqual([]) })
  it('leaves few to ask', () => { expect(rows.filter((r) => mapField(toField(r)).key !== r[4]).length).toBeLessThanOrEqual(4) })
})

describe('storage and model output', () => {
  it('encrypts at rest and refuses the wrong passphrase', () => {
    const dir = tmp(), v = new Vault(dir, 'one'); v.write('cases/a', { n: 'LINDEN' })
    expect(readFileSync(`${dir}/cases/a.enc`).includes('LINDEN')).toBe(false); expect(new Vault(dir, 'one').read('cases/a')).toEqual({ n: 'LINDEN' }); expect(() => new Vault(dir, 'two')).toThrow(/passphrase/)
    expect(() => v.read('../a')).toThrow()
  })
  it.each([['<think>{"a":0}</think>\n```json\n{"a":1}\n```'], ['Sure! {"a":1} hope that helps'], ['{"a":1}']])('finds JSON in %s', (s) => { expect(extractJson(s)).toEqual({ a: 1 }) })
})
