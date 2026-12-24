import type { Gate, GateField } from '../domain/case.ts'

type Update = { update_id: number; message?: { date: number; text?: string; chat: { id: number | string } } }
export interface PhoneHost {
  questions(): Gate[]
  /** Throws with a sentence for the applicant when an answer does not fit. */
  answer(gateId: string, answers: Record<string, string>): void
  check(f: GateField, value: string): string | null
  status(): string
}
/**
 * Lets the applicant answer a form's questions from one Telegram chat. Opt-in, because the question and the answer pass through Telegram.
 * It only ever answers questions. Signing, new addresses, passwords and payments stay in the Clementine window.
 */
export class PhoneReplies {
  private stop = new AbortController()
  private offset = 0
  private now: { gate: Gate; i: number; answers: Record<string, string> } | null = null
  constructor(private bot: { token: string; chatId: string }, private host: PhoneHost, private api = 'https://api.telegram.org') {}
  private async call<T>(method: string, body: object, ms = 10_000): Promise<T> {
    const r = await fetch(`${this.api}/bot${this.bot.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.any([this.stop.signal, AbortSignal.timeout(ms)]) })
    const j = (await r.json()) as { ok: boolean; result: T }; if (!j.ok) throw new Error(`Telegram answered ${r.status}`); return j.result
  }
  private say = (text: string, options: string[] = []) => this.call('sendMessage', { chat_id: this.bot.chatId, text, reply_markup: options.length && options.length <= 12 ? { keyboard: options.map((o) => [{ text: o }]), one_time_keyboard: true, resize_keyboard: true } : { remove_keyboard: true } })
  private async put() {
    const n = this.now!, f = n.gate.fields![n.i], many = n.gate.fields!.length
    await this.say(`${many > 1 ? `${n.i + 1} of ${many}. ` : ''}${f.title}${f.error ? `\n${f.error}` : ''}${f.input === 'date' ? '\nFor example 5 March 2027.' : ''}${f.required ? '' : '\nSend a dash to leave it empty.'}`, f.options)
  }
  /** Called whenever a question opens or closes. */
  async look() {
    if (this.now && !this.host.questions().some((g) => g.id === this.now!.gate.id)) { this.now = null; await this.say('That was answered on your computer.').catch(() => {}) }
    if (this.now) return
    const gate = this.host.questions()[0]; if (!gate) return
    this.now = { gate, i: 0, answers: {} }; await this.put().catch(() => { this.now = null })
  }
  private async take(text: string) {
    if (/^\/?(status|help|start)$/i.test(text)) return void (await this.say(this.host.status()))
    const n = this.now; if (!n) return void (await this.say(`Nothing to answer right now. ${this.host.status()}`))
    const f = n.gate.fields![n.i], blank = /^[-–—]$/.test(text), v = blank ? '' : f.options.length ? f.options.find((o) => o.toLowerCase() === text.toLowerCase()) ?? '' : text
    const bad = !v && f.required ? (f.options.length ? 'Choose one of the options.' : 'This one is needed.') : v ? this.host.check(f, v) : null
    if (bad) { await this.say(bad); return this.put() }
    n.answers[f.id] = v; if (++n.i < n.gate.fields!.length) return this.put()
    this.now = null
    try { this.host.answer(n.gate.id, n.answers); await this.say('Thank you. Carrying on.') } catch (e) { await this.say((e as Error).message) }
  }
  start() {
    void (async () => {
      let wait = 1000
      // Whatever was sent before Clementine opened is not an answer to anything.
      try { const old = await this.call<Update[]>('getUpdates', { offset: -1, timeout: 0 }); if (old.length) this.offset = old.at(-1)!.update_id + 1 } catch { /* tried again below */ }
      void this.look()
      while (!this.stop.signal.aborted) {
        try {
          for (const u of await this.call<Update[]>('getUpdates', { offset: this.offset, timeout: 25, allowed_updates: ['message'] }, 35_000)) {
            this.offset = u.update_id + 1
            // Anyone can write to a bot. Only the chat the applicant named is listened to.
            if (u.message?.text && String(u.message.chat.id) === String(this.bot.chatId)) await this.take(u.message.text.trim())
          }
          wait = 1000
        } catch { if (!this.stop.signal.aborted) await new Promise((r) => setTimeout(r, wait)); wait = Math.min(60_000, wait * 2) }
      }
    })()
  }
  halt() { this.stop.abort() }
}
