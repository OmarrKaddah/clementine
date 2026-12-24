import type { Watch, WatchWindow } from '../domain/case.ts'
import { addMonths, parseDate } from '../domain/dates.ts'
import type { PortalPage, Slot } from '../infrastructure/browser.ts'
import type { Deps } from './ports.ts'
import { buttonRole, friendly } from './runner.ts'

/** Visa centres serve everyone from the same calendar. Checking faster than this gains little and gets accounts blocked. */
export const MIN_MINUTES = 5

export const slotDate = (s: Slot) => parseDate(s.month ? `${s.raw} ${s.month}` : s.raw)?.iso ?? null
export const slotTime = (s: Slot) => {
  const m = s.raw.match(/^(\d{1,2})[:.](\d{2})(?:\s?([ap])m)?$/i); if (!m) return null
  const h = m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1]
  return `${String(h).padStart(2, '0')}:${m[2]}`
}
export const inWindow = (iso: string, w: WatchWindow) => iso >= w.from && iso <= w.to && (!w.weekdays.length || w.weekdays.includes(new Date(iso + 'T00:00Z').getUTCDay()))

export class Watcher {
  private timer: NodeJS.Timeout | null = null
  private dead = false
  constructor(public watch: Watch, private open: () => Promise<PortalPage>, private save: (w: Watch) => void, private deps: Pick<Deps, 'notify'>, private unit = 60_000) {}
  private set(p: Partial<Watch>) { this.watch = { ...this.watch, ...p }; this.save(this.watch) }
  start() { this.dead = false; this.set({ state: 'watching', message: 'Watching' }); void this.tick() }
  stop() { this.dead = true; if (this.timer) clearTimeout(this.timer); this.set({ state: 'stopped', message: 'Stopped', nextCheck: undefined }) }
  halt() { this.dead = true; if (this.timer) clearTimeout(this.timer) }
  private again(factor = 1) {
    if (this.dead) return
    const ms = Math.max(MIN_MINUTES, this.watch.everyMinutes) * factor * this.unit
    this.set({ nextCheck: new Date(Date.now() + ms).toISOString() }); this.timer = setTimeout(() => void this.tick(), ms)
  }
  async tick(): Promise<void> {
    let p: PortalPage | null = null
    try {
      p = await this.open(); await p.goto(this.watch.url)
      const o = await p.observe(), at = new Date().toISOString()
      this.set({ checks: this.watch.checks + 1, lastCheck: at })
      if (o.signals.refused) { this.set({ message: 'The portal refused the check. Trying again much later.' }); return this.again(6) }
      if (o.signals.password || o.signals.captcha || o.signals.otp) {
        this.set({ state: 'needs-you', message: o.signals.password ? 'The portal signed you out. Sign in again, then resume.' : 'The portal wants to check you are a person. Open it, then resume.', nextCheck: undefined })
        this.deps.notify({ title: 'Your appointment watch needs you', body: this.watch.message, urgent: true }); return
      }
      const found = await this.search(p)
      if (this.dead) return
      if (!found) { this.set({ message: 'Nothing in your window yet' }); return this.again() }
      const seen = this.watch.seen.includes(found.date)
      if (this.watch.mode === 'tell') {
        this.set({ state: 'found', found: { date: found.date }, seen: [...this.watch.seen, found.date].slice(-50), message: `${found.date} is open` })
        if (!seen) this.deps.notify({ title: `Appointment open on ${found.date}`, body: 'Open Clementine to book it before it goes.', urgent: true })
        return this.again()
      }
      await this.book(p, found)
    } catch (e) { if (!this.dead) { this.set({ message: `Last check failed. ${friendly(e)}` }); this.again() } } finally { await p?.page.close().catch(() => {}) }
  }
  private async search(p: PortalPage) {
    const w = this.watch.window
    for (let i = 0; i < 7; i++) {
      const s = await p.slots()
      const hits = s.slots.filter((x) => x.kind === 'date').map((x) => ({ slot: x, date: slotDate(x) })).filter((x): x is { slot: Slot; date: string } => !!x.date && inWindow(x.date, w)).sort((a, b) => a.date.localeCompare(b.date))
      if (hits.length) return hits[0]
      if (!s.next || addMonths(new Date().toISOString().slice(0, 10), i).slice(0, 7) >= w.to.slice(0, 7)) return null
      if (!(await p.nextMonth())) return null
    }
    return null
  }
  /** Runs only when the applicant chose "book" and set the window. Anything unexpected stops and asks. */
  private async book(p: PortalPage, hit: { slot: Slot; date: string }) {
    const w = this.watch.window
    const handOver = (message: string) => { this.set({ state: 'needs-you', found: { date: hit.date }, message, nextCheck: undefined }); this.deps.notify({ title: `Appointment open on ${hit.date}`, body: message, urgent: true }) }
    await p.pressSlot(hit.slot.id)
    const times = (await p.slots()).slots.filter((x) => x.kind === 'time').map((x) => ({ id: x.id, t: slotTime(x)! })).filter((x) => x.t >= w.earliest && x.t <= w.latest).sort((a, b) => a.t.localeCompare(b.t))
    const anyTimes = (await p.slots()).slots.some((x) => x.kind === 'time')
    if (anyTimes && !times.length) { this.set({ message: `${hit.date} is open, but not at your hours` }); return this.again() }
    if (times.length) await p.pressSlot(times[0].id)
    for (let i = 0; i < 3; i++) {
      const o = await p.observe()
      if (o.signals.thanks || (o.signals.reference && i > 0)) {
        this.set({ state: 'booked', found: { date: hit.date, time: times[0]?.t }, reference: o.signals.reference || undefined, message: `Booked ${hit.date}${times[0] ? ` at ${times[0].t}` : ''}`, nextCheck: undefined })
        this.deps.notify({ title: 'Appointment booked', body: this.watch.message, urgent: true }); return
      }
      if (o.signals.payment || o.signals.captcha || o.signals.password || o.signals.otp) return handOver('The portal wants payment or a person check before it books. Finish it yourself.')
      const b = o.buttons.find((x) => !x.disabled && buttonRole(x.text) === 'commit') ?? o.buttons.find((x) => !x.disabled && buttonRole(x.text) === 'advance' && !/month/i.test(x.text))
      if (!b) return handOver('A slot is open but the booking page is unfamiliar. Finish it yourself.')
      // The page must still show the date being booked.
      const [y, , d] = hit.date.split('-'), body = await p.page.innerText('body')
      if (!body.includes(hit.date) && !(body.includes(y) && new RegExp(`\\b0?${+d}\\b`).test(body))) return handOver('The booking page does not show the date that was picked.')
      await p.press(b)
    }
    handOver('The booking was not confirmed. Check the portal.')
  }
}
