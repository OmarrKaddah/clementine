import { createRequire } from 'node:module'
import iso from 'i18n-iso-countries'
import { norm, editRatio } from './text.ts'

const LANGS = ['en', 'de', 'fr', 'es', 'it', 'pt', 'tr']
const require = createRequire(import.meta.url)
for (const l of LANGS) iso.registerLocale(require(`i18n-iso-countries/langs/${l}.json`))

// Codes that ICAO documents and portals use outside ISO 3166.
const EXTRA: Record<string, string[]> = {
  UTO: ['utopia', 'utopian'], NVA: ['norvania', 'norvanian'],
  GBR: ['united kingdom', 'great britain', 'uk', 'britain', 'grossbritannien', 'england', 'gb'], USA: ['united states', 'usa', 'us', 'united states of america', 'vereinigte staaten von amerika', 'etats unis'],
  CZE: ['czech republic', 'tschechische republik'], KOR: ['korea', 'south korea', 'korea republic of', 'korea republik', 'republic of korea'], PRK: ['north korea', 'korea democratic peoples republic of', 'korea demokratische volksrepublik'],
  COD: ['congo democratic republic of the', 'kongo demokratische republik', 'dr congo'], COG: ['congo republic of the', 'kongo republik'], TUR: ['turkey', 'turkiye', 'turkei'], VNM: ['viet nam', 'vietnam'],
  RUS: ['russia', 'russian federation', 'russische foderation'], SYR: ['syria', 'syrian arab republic', 'syrien'], LAO: ['laos'], MDA: ['moldova', 'moldau'], TZA: ['tanzania'], VEN: ['venezuela'], BOL: ['bolivia', 'bolivien'], IRN: ['iran'],
  PSE: ['palestine', 'palestinian authority', 'palestinian territories', 'palastinen autonomiebehorde', 'palestinian territory occupied'], VAT: ['vatican city', 'holy see', 'vatican city state', 'vatikanstadt'], CPV: ['cape verde', 'cabo verde', 'kap verde'], CIV: ['ivory coast', 'cote d ivoire'], BRN: ['brunei', 'brunei darussalam'], MKD: ['north macedonia', 'macedonia'], ARE: ['uae', 'united arab emirates'], XKX: ['kosovo'], FSM: ['micronesia', 'mikronesien'], BLR: ['belarus'], NLD: ['netherlands', 'holland', 'the netherlands'], DEU: ['germany', 'd'], SWZ: ['eswatini', 'swaziland'], MMR: ['myanmar', 'burma'], STP: ['sao tome and principe'], TWN: ['taiwan'], HKG: ['hong kong', 'hongkong', 'hong kong sar china', 'china sar hongkong', 'china sar hong kong'], MAC: ['macau', 'macao', 'china sar macau', 'china sar macao'], TLS: ['east timor', 'timor leste'], WSM: ['samoa', 'west samoa', 'western samoa'], TCA: ['turks and caicos', 'turks and caicos isl', 'turks and caicos islands'], NIU: ['niue', 'niue island'],
}
const DEMONYMS: Record<string, string> = {
  EGY: 'egyptian', SAU: 'saudi', MAR: 'moroccan', DZA: 'algerian', TUN: 'tunisian', LBY: 'libyan', SDN: 'sudanese', JOR: 'jordanian', LBN: 'lebanese', SYR: 'syrian', IRQ: 'iraqi', YEM: 'yemeni', KWT: 'kuwaiti', QAT: 'qatari', BHR: 'bahraini', OMN: 'omani', ARE: 'emirati', PSE: 'palestinian', IRN: 'iranian', TUR: 'turkish', PAK: 'pakistani', IND: 'indian', BGD: 'bangladeshi', LKA: 'sri lankan', NPL: 'nepali', AFG: 'afghan', NGA: 'nigerian', GHA: 'ghanaian', KEN: 'kenyan', ETH: 'ethiopian', UGA: 'ugandan', TZA: 'tanzanian', ZAF: 'south african', SEN: 'senegalese', CIV: 'ivorian', CMR: 'cameroonian', COD: 'congolese', PHL: 'filipino', IDN: 'indonesian', VNM: 'vietnamese', THA: 'thai', MYS: 'malaysian', CHN: 'chinese', JPN: 'japanese', KOR: 'south korean', RUS: 'russian', UKR: 'ukrainian', KAZ: 'kazakh', UZB: 'uzbek', AZE: 'azerbaijani', ARM: 'armenian', GEO: 'georgian', FRA: 'french', DEU: 'german', ITA: 'italian', ESP: 'spanish', PRT: 'portuguese', NLD: 'dutch', BEL: 'belgian', GRC: 'greek', GBR: 'british', IRL: 'irish', USA: 'american', CAN: 'canadian', AUS: 'australian', BRA: 'brazilian', MEX: 'mexican', COL: 'colombian', PER: 'peruvian', ECU: 'ecuadorian', BOL: 'bolivian', VEN: 'venezuelan', CUB: 'cuban',
}
const index = new Map<string, string>()
const put = (name: string, code: string) => { const n = norm(name); if (n && !index.has(n)) index.set(n, code) }
for (const [code, names] of Object.entries(EXTRA)) { put(code, code); names.forEach((n) => put(n, code)) }
for (const l of LANGS) for (const [a2, names] of Object.entries(iso.getNames(l, { select: 'all' }))) {
  const a3 = iso.alpha2ToAlpha3(a2); if (!a3) continue
  put(a3, a3); put(a2, a3); (Array.isArray(names) ? names : [names]).forEach((n) => put(n as string, a3))
}
for (const [c, d] of Object.entries(DEMONYMS)) put(d, c)

/** Exact names only. Cheap enough to ask about every word on a page. */
export const isCountryWord = (n: string) => index.has(n) && n.length > 1
const codes = new Map<string, string | null>()
/** Any reasonable spelling to an alpha-3 code: name in four languages, demonym, ISO code. */
export function countryCode(s: string): string | null {
  const n = norm(s.replace(/\\/g, '')), short = norm(s.replace(/\\/g, '').replace(/\(.*?\)/g, ' '))
  if (!codes.has(n)) { if (codes.size > 5000) codes.clear(); codes.set(n, find(n) ?? (short !== n ? find(short) : null)) }
  return codes.get(n)!
}
function find(n: string): string | null {
  if (!n) return null
  const hit = index.get(n) ?? index.get(n.replace(/^(republic|kingdom|state|arab republic) of (the )?/, '')) ?? index.get(n.replace(/^the /, '')) ?? index.get(n.replace(/^(.+) \1$/, '$1'))
  if (hit) return hit
  if (n.length < 5) return null
  let best = '', score = 0
  for (const [name, code] of index) { if (Math.abs(name.length - n.length) > 2) continue; const r = editRatio(n, name); if (r > score) { score = r; best = code } }
  return score >= 0.88 ? best : null
}
export function countryName(code: string): string {
  if (code === 'UTO') return 'Utopia'
  if (code === 'NVA') return 'Norvania'
  if (code === 'XKX') return 'Kosovo'
  return iso.getName(code, 'en', { select: 'official' }) ? (new Intl.DisplayNames('en', { type: 'region' }).of(iso.alpha3ToAlpha2(code)!) ?? code) : code
}
export const SCHENGEN = ['AUT', 'BEL', 'BGR', 'HRV', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'ISL', 'ITA', 'LVA', 'LIE', 'LTU', 'LUX', 'MLT', 'NLD', 'NOR', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE', 'CHE']
