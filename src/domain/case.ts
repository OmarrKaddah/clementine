import type { DocType } from './documents.ts'
import type { FactSheet } from './facts.ts'
import type { Opinion } from '../application/opinion.ts'
import type { Booking, Terms } from './bookings.ts'

export interface CaseDoc { id: string; name: string; mime: string; bytes: number; type: DocType; method: 'text' | 'ocr' | 'none'; notes: string[]; /** The document is in Arabic. */ arabic?: boolean; /** An English version exists, with this many lines to look at twice. */ translated?: { at: string; doubts: number }; image?: { width: number; height: number }; addedAt: string }
export interface LedgerEntry {
  id: string; page: string; section: string; url: string; question: string; key: string | null; typed: string
  from: string; via: 'learned' | 'lexicon' | 'model' | 'applicant'; note?: string; ms: number; stale?: boolean
  /** Read by OCR and neither proved by a check digit nor confirmed by the applicant. */
  unproved?: boolean
  parts?: Record<string, string>
}
export type GateType = 'question' | 'signin' | 'captcha' | 'otp' | 'payment' | 'host' | 'refused' | 'stuck' | 'sign' | 'slot'
export interface GateField { id: string; title: string; section: string; key: string | null; input: 'text' | 'date' | 'choice'; options: string[]; required: boolean; error?: string; value?: string }
export interface Gate {
  id: string; caseId: string; type: GateType; title: string; detail: string; openedAt: string
  fields?: GateField[]
  /** Signing: exactly what is about to be sent, and a fingerprint of it. */
  sign?: { hash: string; button: string; declarations: string[]; blanks: string[]; warnings: string[]; /** For a booking: the price and cancellation terms, as the page puts them. */ terms?: Terms }
}
export type RunState = 'running' | 'waiting' | 'yours' | 'done' | 'failed' | 'stopped'
export interface RunStats { pages: number; fields: number; modelCalls: number; activeMs: number; fillMs: number }
export interface Move { page: string; text: string; why: string; via: 'model' | 'learned' | 'person' }
export interface Run { id: string; caseId: string; url: string; state: RunState; now: string; startedAt: string; endedAt?: string; ledger: LedgerEntry[]; stats: RunStats; reference?: string; error?: string
  /** This run makes a booking. It is never the application itself. */
  booking?: boolean
  /** Why it went ahead without a last look. */
  unattended?: string
  /** The page it was on, so a stopped run can carry on from there. */
  at?: string
  /** Titles of the pages photographed as they were left. The pictures stay in memory and go when Clementine closes. */
  frames: string[]
  /** Moves the rules did not know: who found them, and why. */
  moves?: Move[]
  /** It works in a tab of the applicant's own Chrome. */
  own?: boolean }

export interface WatchWindow { from: string; to: string; earliest: string; latest: string; weekdays: number[] }
export interface Watch {
  id: string; caseId: string; url: string; everyMinutes: number; window: WatchWindow
  /** 'tell' pings you. 'book' takes the first slot inside the window you set, without asking again. */
  mode: 'tell' | 'book'
  state: 'watching' | 'found' | 'booked' | 'needs-you' | 'stopped' | 'failed'
  checks: number; lastCheck?: string; nextCheck?: string; found?: { date: string; time?: string }; seen: string[]; message: string; reference?: string
}
export interface Auto {
  on: boolean; /** The step it is on, in words. */ step: string
  /** Where to book a stay, if one is missing. */ stayUrl: string
  /** Books on its own up to this total, only with free cancellation and nothing to pay now. Zero means always ask. */ maxPrice: number; currency: string
  /** Sends without a last look when every answer matches the file and the page makes no declaration. */ send: boolean
  /** Appointment page to watch afterwards, and the days that suit. */ slots: { url: string; from: string; to: string } | null
}
export interface Note { at: string; who: 'you' | 'clementine'; text: string }
export interface Case {
  id: string; title: string; packId: string; portalUrl: string; createdAt: string
  sheet: FactSheet; docs: CaseDoc[]; lastRun?: Run; watch?: Watch; notes: Note[]
  /** Hands-free: what may happen without asking. Set by the applicant, off by default. */
  auto?: Auto
  /** What a second model found wrong, if anything. */ opinion?: Opinion
  bookings?: Booking[]; /** The applicant's own words for a day of the trip. */ plan?: Record<string, string>
}
