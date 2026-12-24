import { createHash, randomUUID } from 'node:crypto'
import type { Case, CaseDoc, Move, GateField, GateType, LedgerEntry, Run, RunState } from '../domain/case.ts'
import { FACT_BY_KEY, addFact, withDerived, type Fact } from '../domain/facts.ts'
import { fieldTitle, type Action, type Field, type Mapping } from '../domain/form.ts'
import { isDeclaration } from '../domain/lexicon.ts'
import { display, normaliseValue, pageDateFormat, pickOption, resolve, sameAnswer } from '../domain/resolve.ts'
import { parseDate } from '../domain/dates.ts'
import { sameOwner } from '../domain/sites.ts'
import { bestOffer, money, readTerms, refuse, type Terms } from '../domain/bookings.ts'
import { longDate } from '../domain/calendar.ts'
import { norm } from '../domain/text.ts'
import type { Button, LiveInput, Observation, Portal } from '../infrastructure/browser.ts'
import type { Gates } from './gates.ts'
import { mapPage, signature } from './mapping.ts'
import type { Deps } from './ports.ts'
import { DOOR, START, choose, follow, landmark, toRoute, verdict, type Choice } from './pilot.ts'
import type { Item, Survey } from '../infrastructure/browser.ts'

const ADVANCE = /^(save (and |& )?)?(next|continue|proceed|weiter|suivant|continuer|fortfahren|start( (now|application|new application))?|begin|apply now|next step|go to|to step|avanti|continua|siguiente|continuar|seguinte|proximo|avancar|ileri|devam( et)?|sonraki)\b/
const COMMIT = /\b(submit|sign|certify|lodge|finali[sz]e|finish|complete application|send|confirm|book|reserve|absenden|einreichen|abschliessen|buchen|soumettre|envoyer|confirmer|reserver|valider|invia|conferma|firma|enviar|confirmar|firmar|presentar|submeter|assinar|gonder|onayla|imzala)\b/
const PAY = /\b(pay|payment|checkout|zahlen|payer|paiement|paga|pagamento|pagar|pago|ode|odeme)\b/
const AVOID = /\b(back|previous|cancel|delete|remove|reset|clear|log ?out|sign out|sign in|log ?in|register|new application|import|scan|help|assistant|zuruck|abbrechen|loschen|annuler|retour|print|download|indietro|annulla|volver|atras|cancelar|voltar|geri|iptal)\b/

const knownWay = (text: string) => ADVANCE.test(norm(text))
export type ButtonRole = 'advance' | 'commit' | 'pay' | 'none'
/** Anything that might send, sign or pay is treated as final. An unfamiliar button is never pressed on its own. */
export function buttonRole(text: string): ButtonRole {
  const n = norm(text)
  if (PAY.test(n)) return 'pay'
  if (AVOID.test(n)) return 'none'
  if (COMMIT.test(n)) return 'commit'
  return ADVANCE.test(n) ? 'advance' : 'none'
}
const DOC_FOR: [CaseDoc['type'], RegExp][] = [['photo', /photo|picture|portrait|lichtbild/], ['passport', /passport|travel document|reisepass|passeport/], ['insurance', /insurance|versicherung|assurance/], ['bank', /bank|financ|funds|statement/], ['hotel', /accommodation|hotel|booking|unterkunft|hebergement/], ['flight', /flight|itinerary|ticket|flug|vol\b/], ['employment', /employ|work|salary/], ['invitation', /invit/]]
export const docFor = (label: string) => DOC_FOR.find(([, r]) => r.test(norm(label)))?.[0] ?? null

/** Two "Street" fields in different sections must not share an answer. */
const customKey = (f: Field) => norm(`${f.sections[0] ?? ''} ${fieldTitle(f)}`)
const blank = (f: Field) => (f.sections[0] ? `${fieldTitle(f)} (${f.sections[0]})` : fieldTitle(f))
const page = (o: Observation) => o.heading || o.title || o.host
const reqOnly = (l: LedgerEntry[]) => createHash('sha256').update(JSON.stringify(l.map((e) => [e.id, e.typed]))).digest('hex')

export interface RunHost {
  case(): Case
  save(mutate: (c: Case) => Case): void
  readDoc(id: string): Buffer | null
  /** Keeps a picture of the page as it stands. */
  capture(n: number): void
}

/** Drives one application from start page to signature. The applicant can take the wheel at any moment. */
export class Runner {
  readonly run: Run
  private stopper = new AbortController()
  private wheel: Promise<void> | null = null
  private giveBack: (() => void) | null = null
  private hosts = new Set<string>()
  private pages = new Set<string>()
  private declared: { field: Field; text: string }[] = []
  private blanks = new Map<string, string>()
  private lastTyped = new Map<string, string>()
  private resumed = Date.now()
  private picked = new Set<string>()
  /** Set the moment something final is pressed. After that, a lost connection is never answered by trying again. */
  private committed = false
  private signed = false
  constructor(private portal: Portal, url: string, private host: RunHost, private gates: Gates, private deps: Deps, private from?: Run, /** Set when the run makes a booking: the trip it is for and how long it must stay free to cancel. */ private booking?: { checkIn: string | null; holdUntil: string | null }) {
    this.run = { id: randomUUID(), caseId: host.case().id, url, state: 'running', now: 'Opening the portal', startedAt: new Date().toISOString(), ledger: [], frames: [], stats: { pages: 0, fields: 0, modelCalls: 0, activeMs: 0, fillMs: 0 } }
    if (booking) this.run.booking = true
    if (portal.own) { this.run.own = true; portal.onTouch = () => { if (this.run.state === 'running') this.takeWheel() } }
    if (from) this.run.ledger = from.ledger.map((e) => ({ ...e }))
  }
  private emit(patch: Partial<Run> = {}) { Object.assign(this.run, patch); this.deps.emit({ type: 'run', run: structuredClone(this.run) }) }
  private setState(state: RunState, now: string) {
    if (this.run.state === 'running' && state !== 'running') this.run.stats.activeMs += Date.now() - this.resumed
    if (this.run.state !== 'running' && state === 'running') this.resumed = Date.now()
    this.emit({ state, now })
  }

  /** The applicant's input always wins. The agent stops at the next instruction and stays stopped until told. */
  takeWheel() {
    if (this.wheel || !['running', 'waiting'].includes(this.run.state)) return
    if (this.run.state === 'waiting') return
    this.wheel = new Promise((r) => { this.giveBack = r }); this.setState('yours', 'You are in control')
  }
  terms?: Terms
  private tried = new Map<string, string[]>()
  private went = new Map<string, string[]>()
  private switched = new Set<string>()
  private steered = 0
  /** What the person pressed while Clementine was stuck. If it helped, it is remembered. */
  private shown: { site: string; mark: string; item: Item; s: Survey } | null = null
  private watching = false
  handBack() { this.giveBack?.(); this.wheel = null; this.giveBack = null; if (this.run.state === 'yours') this.setState('running', 'Reading the page again') }
  stop() { this.stopper.abort(new Error('stopped')); this.giveBack?.() }
  async input(i: LiveInput) { if (i.t !== 'move' && this.run.state === 'running') this.takeWheel(); if (this.watching && i.t === 'down') await this.watch(i.x, i.y).catch(() => {}); await this.portal.input(i) }
  private async checkpoint() { this.stopper.signal.throwIfAborted(); if (this.wheel) await this.wheel; this.stopper.signal.throwIfAborted() }

  private async gate(type: GateType, title: string, detail: string, extra: object = {}, solved?: () => Promise<boolean>) {
    this.setState('waiting', title)
    const a = await this.gates.ask({ caseId: this.run.caseId, type, title, detail, ...extra }, this.stopper.signal, solved)
    this.setState('running', 'Continuing'); return a
  }

  async start(): Promise<Run> {
    try {
      this.emit(); this.hosts.add(new URL(this.run.url).host); for (const h of this.deps.hosts?.(this.host.case()) ?? []) this.hosts.add(h)
      if (this.from?.at) {
        await this.portal.goto(this.from.at).catch(() => {})
        // The portal may have dropped the page or the session. Then the start page is the honest place to begin.
        const o = await this.portal.observe().catch(() => null)
        if (!o || this.portal.status >= 400 || (!o.fields.length && !o.buttons.length)) { this.portal.status = 200; await this.portal.goto(this.run.url) }
      } else { await this.portal.goto(this.run.url); this.hosts.add(new URL(this.portal.url()).host) }
      for (let tries = 0; ; tries++) {
        try { await this.loop(); break } catch (e) {
          if (this.stopper.signal.aborted || tries >= 3 || !/ERR_(CONNECTION|INTERNET|NETWORK|TIMED|NAME|EMPTY|ABORTED)|Timeout|chrome-error/.test(String(e))) throw e
          if (this.committed) throw new Error('The connection dropped just after the last button was pressed. It may have gone through. Check your email or the portal before trying again.')
          this.emit({ now: 'The connection dropped. Trying again' }); await new Promise((r) => setTimeout(r, 1500 * 2 ** tries)); this.stopper.signal.throwIfAborted()
          await this.portal.goto(this.run.at ?? this.run.url).catch(() => {})
        }
      }
    } catch (e) {
      if (this.stopper.signal.aborted) this.setState('stopped', 'Stopped')
      else { this.setState('failed', 'Stopped by an error'); this.emit({ error: friendly(e) }) }
    }
    this.emit({ endedAt: new Date().toISOString() }); return this.run
  }

  private async loop() {
    const s = { last: '', repeats: 0, lost: 0 }
    for (let step = 0; step < 80; step++) {
      // A portal may redraw itself at any moment. Losing hold of a field means looking again, not giving up.
      try { if (await this.step(s)) return; s.lost = 0 } catch (e) {
        if (this.stopper.signal.aborted || !/not attached|is gone|detached|was detached|not visible/i.test(String(e)) || ++s.lost > 4) throw e
        await this.portal.settle()
      }
    }
    throw new Error('This form is longer than Clementine expects. Check the page and start again.')
  }

  /** One look at the page and one move. Returns true once the application is sent. */
  private async step(s: { last: string; repeats: number }): Promise<boolean> {
    await this.checkpoint()
    if (/^chrome-error/.test(this.portal.url())) throw new Error('ERR_CONNECTION')
    if (await this.portal.declineCookies()) await this.portal.settle()
    if (await this.portal.notice()) this.move({ page: '', text: 'Closed a notice', why: 'It was in the way and asked for nothing', via: 'learned' })
    if (!this.run.ledger.length && !this.switched.has(new URL(this.portal.url()).host)) { this.switched.add(new URL(this.portal.url()).host); if (await this.portal.english()) this.move({ page: '', text: 'English', why: 'The page offers it, and it is read best', via: 'learned' }) }
    let o = await this.portal.observe()
    if (!this.hosts.has(o.host) && [...this.hosts].some((h) => sameOwner(h, o.host))) this.hosts.add(o.host)
    if (!this.hosts.has(o.host)) {
      const a = await this.gate('host', `The portal moved to ${o.host}`, `It started on ${[...this.hosts][0]}. Your details are only typed on addresses you approve. Continue on ${o.host}?`)
      if (!a.ok) throw new Error(`You did not approve ${o.host}`)
      this.hosts.add(o.host); return false
    }
    const inner = o.embedded.find((h) => !this.hosts.has(h) && ![...this.hosts].some((x) => sameOwner(x, h)))
    if (inner) {
      const a = await this.gate('host', `Part of this page comes from ${inner}`, `It asks for answers, and it is a different address from ${o.host}. Fill it in too?`)
      if (a.ok) this.hosts.add(inner); else this.portal.blocked.add(inner); return false
    }
    if (o.signals.checking) {
      // Most of these pages let a normal visitor through by themselves. If this one wants something, it is for the person.
      this.emit({ now: 'The site is checking the connection' })
      for (let i = 0; i < 20 && o.signals.checking; i++) { await new Promise((r) => setTimeout(r, 500)); await this.checkpoint(); o = await this.portal.observe() }
      if (o.signals.checking) await this.human('captcha', 'The site wants to know you are a person', 'If the page shows a check, complete it. If it never lets you through, try your own Chrome.', o, (n) => !n.signals.checking)
      return false
    }
    if (o.signals.refused) { await this.gate('refused', 'The portal refused this visit', o.status === 429 ? 'It says there were too many requests. Wait a while before you try again.' : 'It turned this browser away. Clementine does not work around that. In your own Chrome you are a normal visitor, so carry on there.'); return false }
    // Seen on VFS Global: our browser gets "Session expired or invalid" where a normal Chrome gets the sign-in page.
    if (o.signals.missing && this.run.moves?.length && !this.portal.own) { await this.gate('refused', 'The portal will not open this page here', 'It says the page is missing or the session is invalid. The same page may open in your own Chrome, so try it there.'); return false }
    if (o.signals.password) { await this.human('signin', 'Sign in to the portal', 'Click the page and sign in yourself. Clementine does not see or store the password, and carries on once you are in.', o, (n) => !n.signals.password); return false }
    if (o.signals.otp) { await this.human('otp', 'Enter the code they sent you', 'Type the code into the page. Clementine carries on after that.', o, (n) => !n.signals.otp); return false }
    if (o.signals.payment) { await this.human('payment', 'Payment is yours to make', 'Check the amount and pay on the page. Clementine never handles card details.', o, (n) => !n.signals.payment); return false }

    const mark = `${o.url.split('?')[0]}|${o.fields.map(signature).join()}|${o.buttons.map((b) => b.text).join()}`
    s.repeats = mark === s.last ? s.repeats + 1 : 0
    if (mark !== s.last) this.declared = []
    this.pages.add(`${o.url.split('?')[0]}|${page(o)}`); this.run.stats.pages = this.pages.size
    s.last = mark; this.run.at = o.url

    // Guidance pages also say "submitted". Without a single answer typed or a signature given, nothing can have been sent.
    if ((this.run.ledger.length || this.signed) && (o.signals.thanks || o.signals.reference) && !o.fields.some((f) => f.required) && !o.buttons.some((b) => ['commit', 'pay'].includes(buttonRole(b.text)))) {
      this.run.reference = o.signals.reference || undefined; this.expose(o); const did = this.booking ? 'Booked' : 'Sent'; this.setState('done', o.signals.reference ? `${did}. Reference ${o.signals.reference}` : did); return true
    }
    // The portal sent us back without saying which answer it wants, so show the applicant what was left empty.
    o = await this.fill(o, s.repeats === 1 && !o.fields.some((f) => f.invalid))
    await this.checkpoint()
    if (o.signals.captcha) { await this.human('captcha', 'Prove you are a person', 'Solve the check on the page. Clementine does not solve these.', o, (n) => !n.signals.captcha); o = await this.portal.observe() }

    const live = o.buttons.filter((b) => !b.disabled), commit = live.find((b) => buttonRole(b.text) === 'commit'), advance = live.find((b) => buttonRole(b.text) === 'advance')
    const pay = live.find((b) => buttonRole(b.text) === 'pay')
    const target = advance ?? commit
    if (this.booking && !o.fields.some((f) => f.required) && !this.picked.has(o.url)) {
      const list = await this.portal.offers()
      if (list.length > 1 || (list.length && !target)) {
        this.picked.add(o.url); const i = bestOffer(list, this.booking.checkIn, this.booking.holdUntil)
        if (i >= 0) { this.emit({ now: `Choosing the cheapest of ${list.length} that is free to cancel` }); await this.checkpoint(); this.expose(o); await this.portal.pressOffer(i); return false }
      }
    }
    // Four "Continue" buttons that lead to four places are a question, not a way forward.
    const same = target ? live.filter((b) => norm(b.text) === norm(target.text)) : [], places = new Set(same.map((b) => b.to))
    if (target && (places.size > 1 || (same.length > 1 && places.has('')))) {
      if (await this.steer(o, `${same.length} buttons say "${target.text}" and lead to different places`)) return false
      const was = o.url
      await this.human('stuck', 'The page offers a choice', `${same.length} buttons say "${target.text}" and lead to different places. Press the one you want.`, o, (n) => n.url !== was || n.buttons.filter((b) => norm(b.text) === norm(target.text)).length < 2)
      s.last = ''; return false
    }
    if (s.repeats >= 2 || !target) {
      const why = pay ? 'The next button takes a payment, so it is yours to press.' : o.signals.alerts[0] ? `The page says: ${o.signals.alerts[0]}` : 'Clementine is not sure which button moves this forward, and will not guess. Press the right one, then hand back.'
      if (!(pay && !target && this.run.ledger.length) && (await this.steer(o, target ? `Pressing "${target.text}" did not move the form on${o.signals.alerts[0] ? '. The page shows a message' : ''}` : 'No known button moves this page on'))) return false
      const before = o.url
      await this.human(pay ? 'payment' : 'stuck', pay ? 'Payment is yours to make' : 'This page needs a hand', why, o, (n) => n.url !== before)
      s.last = ''; return false
    }
    // A page with a declaration is a signature whatever its button says.
    if (target === commit || this.declared.length) { if (!(await this.sign(o, target))) return false }
    this.emit({ now: `Pressing "${target.text}"` })
    // Look once more: a question that appeared since the last read must be answered before leaving the page.
    const again = await this.portal.observe(), fresh = again.buttons.find((b) => b.text === target.text && !b.disabled)
    if (!fresh || (target !== commit && again.fields.some((f) => f.required && !f.value && !o.fields.some((x) => signature(x) === signature(f))))) { s.last = ''; return false }
    await this.checkpoint(); this.expose(again); if (target === commit) this.committed = true
    try { await this.portal.press(fresh) } catch (e) {
      // Something lies over the button. A click that never landed sent nothing.
      if (!/intercepts pointer events/.test(String(e))) throw e
      this.committed = false; s.last = ''; if (!(await this.steer(again, `Something covers the button "${target.text}"`))) await this.human('stuck', 'Something is in the way', `The button "${target.text}" is covered. Clear the page, then hand back.`, again, () => false); return false
    }
    if (target === commit && this.portal.status < 400 && !/^chrome-error/.test(this.portal.url())) this.committed = false; return false
  }

  private expose(o: Observation) { this.run.frames.push(page(o)); this.host.capture(this.run.frames.length); this.emit() }

  private async human(type: GateType, title: string, detail: string, from: Observation, clear: (n: Observation) => boolean) {
    // A person check counts as solved once the answer has stopped changing, not at the first character.
    let held = '', still = 0
    await this.portal.show?.()
    this.shown = null; this.watching = type === 'stuck'; const was = type === 'stuck' ? await this.portal.look() : ''
    try { await this.gate(type, title, detail, {}, async () => {
      const n = await this.portal.observe(); if (!clear(n)) { still = 0; return false }
      if (type !== 'captcha') return true
      const v = `${n.url}|${n.fields.find((f) => f.id === n.signals.captchaField)?.value ?? ''}`; still = v === held ? still + 1 : 0; held = v; return still >= 2
    }) } finally { this.watching = false }
    await this.portal.settle(); void from
    const seen = this.shown as Runner['shown']; this.shown = null
    if (seen && (await this.portal.look()) !== was && verdict(seen.item, 'moves', seen.s, knownWay, this.run.ledger.length > 0).go === 'press') { this.deps.routes.add(seen.site, seen.mark, toRoute(seen.item, seen.s, 'person')); this.move({ page: page(from), text: seen.item.text, why: 'You showed the way. Remembered for next time', via: 'person' }) }
  }

  private move(m: Move) { this.emit({ moves: [...(this.run.moves ?? []), m].slice(-60) }) }
  private async watch(x: number, y: number) { const s = await this.portal.survey(), id = await this.portal.itemAt(x, y), it = s.items.find((i) => i.id === id); if (it) this.shown = { site: new URL(s.url).host, mark: landmark(s), item: it, s } }
  /** Everything in the file that a page might repeat, so the model never reads it. Country and visa stay: the way depends on them. */
  private secrets(): string[] {
    const c = this.host.case(), out: string[] = []
    for (const [k, f] of Object.entries(withDerived(c.sheet))) { const d = FACT_BY_KEY.get(k); if (!d || d.type === 'country' || d.type === 'enum' || d.type === 'bool') continue; out.push(display(f), String(f.value)) }
    for (const e of this.run.ledger) { const d = e.key ? FACT_BY_KEY.get(e.key) : null; if (d?.type === 'country' || d?.type === 'enum' || d?.type === 'bool' || /^(yes|no|ticked)$/i.test(e.typed)) continue; out.push(e.typed) }
    for (const x of Object.values(c.sheet.custom)) if (!/^(yes|no)$/i.test(x.value)) out.push(x.value)
    return out
  }
  private goal(): string {
    const f = withDerived(this.host.case().sheet), say = (k: string) => (f[k] ? display(f[k]) : '')
    if (this.booking) return 'Book a place to stay that is free to cancel. Get to the guest details and the final step.'
    return [`Fill in and send the application for: ${this.deps.visa?.(this.host.case()) ?? 'a short tourist visa'}.`, say('trip.destination') && `Destination: ${say('trip.destination')}.`, say('contact.country') && `Applying from: ${say('contact.country')}.`, say('identity.nationality') && `Nationality: ${say('identity.nationality')}.`, 'Get to the next part of the application form.'].filter(Boolean).join(' ')
  }

  /**
   * Finds a way on when the rules have none: first a move that worked here before, then a model's. The model names a
   * move and code decides whether it is allowed. Returns false when a person has to look.
   */
  private async steer(o: Observation, problem: string): Promise<boolean> {
    const site = o.host
    for (let turn = 0; turn < 8 && this.steered < 60; turn++) {
      await this.checkpoint()
      const s = await this.portal.survey(), mark = landmark(s), past = this.tried.get(mark) ?? []; this.tried.set(mark, past)
      const old = this.deps.routes.get(site, mark).find((r) => !past.includes(r.text) && follow(r, s)), known = old && follow(old, s)
      let pick: Choice, item = known, via: Move['via'] = 'learned'
      const start = !known && !o.fields.some((f) => f.required) ? (s.items.find((i) => START.test(norm(i.text)) && !past.includes(i.text)) ?? (this.run.ledger.length ? undefined : s.items.find((i) => i.role === 'link' && DOOR.test(norm(i.text)) && !past.includes(i.text)))) : undefined
      if (start) { item = start; pick = { action: 'press', item: start.id, x: 0, y: 0, effect: 'moves', why: DOOR.test(norm(start.text)) ? 'It opens the appointment pages' : 'It opens the application' } }
      else if (known) pick = { action: 'press', item: known.id, x: 0, y: 0, effect: old!.final ? 'sends' : 'moves', why: old!.via === 'person' ? 'You showed this step before' : 'This worked here before' }
      else {
        const llm = this.deps.llm(); if (!llm || past.length >= 10) return false
        this.emit({ now: 'Working out the way' }); this.steered++; via = 'model'
        const image = this.deps.settings().model?.sees ? await this.portal.picture().catch(() => undefined) : undefined
        try { const n = llm.calls; pick = await choose(llm, s, { goal: this.goal(), problem, tried: past }, this.secrets(), this.stopper.signal, image); this.run.stats.modelCalls += llm.calls - n } catch (e) { if (this.stopper.signal.aborted) throw e; return false }
        await this.checkpoint()
        if (pick.action === 'person') return false
        if (pick.action === 'wait') { past.push('waited'); await new Promise((r) => setTimeout(r, 1500)); await this.portal.settle(); return true }
        if (pick.action === 'scroll') { past.push('scrolled down'); if (!(await this.portal.scrollDown())) past.push('there is nothing further down'); continue }
        if (pick.action === 'back') { past.push('went back'); return this.portal.back() }
        item = s.items.find((i) => i.id === pick.item)
        if (pick.action === 'point') { const k = await this.portal.itemAt(pick.x, pick.y); item = s.items.find((i) => i.id === k) }
      }
      if (!item) { past.push('named something that is not on the page'); continue }
      if (past.filter((t) => t === item!.text).length >= 2) return false
      const v = verdict(item, pick.effect, s, knownWay, this.run.ledger.length > 0)
      if (v.go === 'no') { past.push(`"${item.text}" is not allowed: ${v.why}`); continue }
      if (v.go === 'person') { const was = await this.portal.look(); await this.human('stuck', 'This step is yours', v.why, o, () => false); return (await this.portal.look()) !== was }
      if (v.go === 'sign') {
        // Same road as any other final button: approval of the exact answers, then one press.
        if (!(await this.sign(o, { id: -1, text: item.text, disabled: false, submit: true, to: '' }))) return true
        const now = await this.portal.survey(), same = now.items.find((i) => i.text === item!.text && i.role === item!.role); if (!same) return true
        this.expose(o); this.committed = true; await this.portal.pressItem(same.id); if (this.portal.status < 400 && !/^chrome-error/.test(this.portal.url())) this.committed = false
        this.move({ page: page(o), text: item.text, why: 'You approved this', via }); if (!known) this.deps.routes.add(site, mark, toRoute(item, s, 'model', true)); return true
      }
      this.emit({ now: `Pressing "${item.text.slice(0, 60)}"` })
      const did = await this.portal.pressItem(item.id).catch((e) => { if (this.stopper.signal.aborted) throw e; return false })
      if (!did) { past.push(item.text); if (known) this.deps.routes.later(site, mark, item.text); continue }
      // The page is different now, so what failed before may work.
      const worked = [...(this.went.get(mark) ?? []), item.text]; this.went.set(mark, worked); this.tried.set(mark, [...worked]); this.move({ page: page(o), text: item.text, why: pick.why, via })
      if (!known && via === 'model') this.deps.routes.add(site, mark, toRoute(item, s, 'model'))
      return true
    }
    return false
  }

  private log(o: Observation, f: Field, m: Mapping | null, typed: string, from: string, via: LedgerEntry['via'], ms: number, note?: string, unproved?: boolean) {
    const id = createHash('sha1').update(`${o.url.split('?')[0]}|${m?.part ? `${f.sections[0]}|${m.key}` : signature(f)}`).digest('hex').slice(0, 12)
    const i = this.run.ledger.findIndex((x) => x.id === id)
    // Day, month and year boxes are one answer to the person reading it.
    const parts = m?.part ? { ...(this.run.ledger[i]?.parts ?? {}), [m.part]: typed } : undefined
    const e: LedgerEntry = { id, page: page(o), section: f.sections[0] ?? '', url: o.url.split('?')[0], question: m?.part ? f.group.replace(/[*:]/g, '').trim() || fieldTitle(f) : fieldTitle(f), key: m?.key ?? null, typed: parts ? ['day', 'month', 'year'].map((p) => parts[p]).filter(Boolean).join(' ') : typed, from, via, ms, ...(note ? { note } : {}), ...(unproved ? { unproved } : {}), ...(parts ? { parts } : {}) }

    if (i >= 0) this.run.ledger[i] = e; else this.run.ledger.push(e)
  }
  private unproved = (f: Fact, c: Case) => { const s = f.source; return f.status === 'read' && s.kind === 'document' && c.docs.find((d) => d.id === s.docId)?.method === 'ocr' }
  private sourceOf(f: Fact): string { return f.source.kind === 'document' ? f.source.docName : f.source.kind === 'user' ? 'Your answer' : `Worked out from ${f.source.from.map((k) => FACT_BY_KEY.get(k)!.label.toLowerCase()).join(' and ')}` }

  /** Fills until the page stops asking for more: answers often reveal further questions. */
  private async fill(o: Observation, insist = false): Promise<Observation> {
    // If boxes marked as required are still empty, those are what the portal wants. Do not ask about the rest.
    if (insist && o.fields.some((f) => f.required && !f.value && !isDeclaration(f))) insist = false
    const site = o.host, tried = new Map<string, string>()
    // Errors already on the page when we arrived belong to the value that was there. A new value deserves a fresh try.
    const refused = new Map(o.fields.filter((f) => f.invalid).map((f) => [signature(f), this.lastTyped.get(signature(f)) ?? f.value]))
    const wasRefused = (f: Field, typed: string) => f.invalid && (refused.has(signature(f)) ? refused.get(signature(f)) === typed : tried.get(signature(f)) === typed)
    for (let pass = 0; pass < 8; pass++) {
      if (!o.fields.length) return o
      const t0 = performance.now(), callsBefore = this.deps.llm()?.calls ?? 0
      this.emit({ now: pass ? 'The form asked for more' : `Reading ${page(o)}` })
      const { maps, disputed } = await mapPage(site, o.fields, this.deps, this.stopper.signal, this.booking ? true : undefined)
      this.run.stats.modelCalls += (this.deps.llm()?.calls ?? 0) - callsBefore
      const c = this.host.case(), facts = withDerived(c.sheet)
      const acts: { field: Field; action: Action }[] = [], meta = new Map<number, { m: Mapping; typed: string; from: string; via: LedgerEntry['via']; note?: string; unproved?: boolean }>()
      const combos: { field: Field; m: Mapping; want: string; fact?: Fact }[] = [], open: GateField[] = [], openFields = new Map<string, Field>()
      const need = (f: Field, key: string | null, error?: string, value?: string) => {
        const id = String(f.id); openFields.set(id, f)
        // Some pages print the question only as a heading, and an error in its place once it was missed.
        const bare = !key && f.kind === 'choice' && (!norm(f.group) || /^(you must|please) (answer|select|choose)|^(this|an answer) (question )?is required/.test(norm(f.group)) || norm(f.group) === norm(f.invalid) || Object.values(facts).some((x) => norm(display(x)) === norm(f.group)))
        const def = key ? FACT_BY_KEY.get(key) : undefined, opts = f.options.map((x) => x.label).filter((x) => norm(x) && !/^(please|select|choose|bitte)/i.test(x))
        open.push({ id, title: key && !error ? def!.question : bare && o.heading ? o.heading : fieldTitle(f), section: f.sections[0] ?? page(o), key, input: opts.length ? 'choice' : def?.type === 'date' || f.kind === 'date' ? 'date' : def?.type === 'bool' ? 'choice' : 'text', options: opts.length ? opts : def?.type === 'bool' ? ['Yes', 'No'] : [], required: f.required, ...(error ? { error } : {}), ...(value ? { value } : {}) })
      }
      this.declared = []
      // One question on a page of its own needs its answer before the way on is pressed, whether or not the page says so.
      const lone = o.fields.length <= 2 ? o.fields.filter((f) => f.kind === 'choice' && f.options.length > 1 && !f.value && !/\boptional\b/.test(norm(`${f.group} ${f.label} ${f.hint}`))) : []
      for (const f of o.fields) {
        if (lone.includes(f)) f.required = true
        if (f.id === o.signals.captchaField) continue
        if (isDeclaration(f)) { this.declared.push({ field: f, text: fieldTitle(f) }); continue }
        if (f.kind === 'file') { await this.attach(o, f, c, need); continue }
        const sig = signature(f), m = maps.get(f.id)!
        // "Select your language": the questions are read best in English.
        const en = !f.value && f.options.length > 2 && /\blanguage|sprache|langue|idioma|lingua\b/.test(norm(`${f.group} ${f.label}`)) ? f.options.findIndex((x) => /^english\b/i.test(x.label)) : -1
        if (en >= 0) { acts.push({ field: f, action: { type: 'option', index: en } }); meta.set(f.id, { m, typed: f.options[en].label, from: 'Language of the questions', via: 'lexicon' }); continue }
        const custom = c.sheet.custom[customKey(f)]
        if (disputed.has(f.id)) { if (f.value) continue; need(f, null); continue }
        if (m.key === null) {
          if (custom && f.kind === 'combobox' && !f.options.length) { if (!norm(f.value).includes(norm(custom.value)) && tried.get(sig) !== 'combo') { combos.push({ field: f, m, want: custom.value }); continue } if (f.value) continue }
          else if (custom) {
            const r = this.fromText(f, custom.value)
            if (r) { if (wasRefused(f, r.typed)) need(f, null, `The portal says: ${f.invalid}`, r.typed); else if (r.typed !== f.value) { acts.push({ field: f, action: r.action }); meta.set(f.id, { m, typed: r.typed, from: 'Your answer', via: 'applicant' }) } continue }
          }
          if ((f.required || insist) && !f.value) need(f, null); else if (!f.value) this.blanks.set(sig, blank(f))
          continue
        }
        const fact = facts[m.key]
        if (!fact) { if (f.required || insist) need(f, m.key); else this.blanks.set(sig, blank(f)); continue }
        if (f.kind === 'combobox' && !f.options.length) { if (!f.value || !norm(f.value).includes(norm(display(fact)))) { if (tried.get(sig) !== 'combo') combos.push({ field: f, m, want: display(fact), fact }) } continue }
        const r = resolve(f, fact, m.part, pageDateFormat(o.fields))
        if (!r.ok) { if (f.required || r.reason !== 'no-option') need(f, null, r.reason === 'no-option' ? `The form has no option for "${r.detail}"` : r.detail, r.reason === 'too-long' ? display(fact) : undefined); else this.blanks.set(sig, blank(f)); continue }
        if (wasRefused(f, r.typed)) { need(f, m.key, `The portal says: ${f.invalid}`, r.typed); continue }
        const holds = f.kind === 'checkbox' ? (f.value === 'on') === (r.action.type === 'check' && r.action.on) : sameAnswer(f.value, r.typed)
        this.blanks.delete(sig)
        if (holds && this.run.ledger.some((e) => (e.question === fieldTitle(f) && e.typed === r.typed) || (m.part && e.key === m.key && e.parts?.[m.part] === r.typed))) continue
        acts.push({ field: f, action: r.action }); meta.set(f.id, { m, typed: r.typed, from: this.sourceOf(fact), via: m.via === 'none' ? 'lexicon' : m.via, note: r.note, unproved: this.unproved(fact, c) })
      }
      await this.checkpoint()
      let changed = false
      if (acts.length) {
        this.emit({ now: `Filling ${acts.length} ${acts.length === 1 ? 'answer' : 'answers'}` })
        const pace = this.deps.settings().pace, groups = pace ? acts.map((a) => [a]) : [acts]
        for (const g of groups) {
          await this.checkpoint()
          const f0 = performance.now(), res = await this.portal.apply(g), each = (performance.now() - f0) / g.length
          this.run.stats.fillMs += performance.now() - f0
          for (const x of res) {
            const mt = meta.get(x.field.id)!, sig = signature(x.field)
            if (x.ok) { changed = true; this.run.stats.fields++; this.log(o, x.field, mt.m, mt.typed, mt.from, mt.via, Math.round(each), mt.note, mt.unproved) }
            else if (tried.has(sig)) need(x.field, mt.m.key, `The page would not keep "${mt.typed}"`, mt.typed)
            else changed = true
            tried.set(sig, mt.typed); this.lastTyped.set(sig, mt.typed)
          }
          this.emit(); if (pace) await new Promise((r) => setTimeout(r, pace))
        }
      }
      for (const x of combos) {
        await this.checkpoint(); tried.set(signature(x.field), 'combo')
        const opts = await this.portal.openCombo(x.field, x.want), i = x.fact ? pickOption(FACT_BY_KEY.get(x.fact.key), x.fact.value, opts) : opts.findIndex((p) => norm(p.label) === norm(x.want))
        if (i < 0) { await this.portal.closeCombo(); need(x.field, null, `The form has no option for "${x.want}"`); continue }
        if (!(await this.portal.pickCombo(x.field, i))) { need(x.field, null, `The page would not keep "${x.want}"`); continue }
        changed = true; this.run.stats.fields++
        this.log(o, x.field, x.m, opts[i].label, x.fact ? this.sourceOf(x.fact) : 'Your answer', x.fact ? (x.m.via === 'none' ? 'lexicon' : x.m.via) : 'applicant', Math.round(performance.now() - t0), undefined, x.fact && this.unproved(x.fact, c))
      }
      // Ask only once the page has gone quiet. An answer just typed may have removed the question.
      if (open.length && !changed) {
        const a = await this.gate('question', open.length === 1 ? open[0].title : `${open.length} questions about you`, open.some((q) => q.error) ? 'Something on this page needs correcting.' : insist ? `${o.signals.alerts[0] ? `The page says: ${o.signals.alerts[0]}` : 'The portal sent this page back without saying why.'} These were left empty.` : 'The form asks for details that are not in your file. Your answers are kept for next time.', { fields: open })
        if (!a.ok) throw new Error('You closed the questions')
        this.record(a.answers ?? {}, open, openFields, site); insist = false; o = await this.portal.observe(); continue
      }
      if (!changed) return o
      await this.portal.settle(); o = await this.portal.observe()
    }
    return o
  }

  private fromText(f: Field, value: string): { action: Action; typed: string } | null {
    if (f.kind === 'checkbox') return { action: { type: 'check', on: /^(yes|on|true)$/i.test(value) }, typed: value }
    if (f.options.length) { const i = f.options.findIndex((o) => norm(o.label) === norm(value)); return i >= 0 ? { action: { type: 'option', index: i }, typed: f.options[i].label } : null }
    return { action: { type: 'text', value }, typed: value }
  }
  private record(answers: Record<string, string>, open: GateField[], fields: Map<string, Field>, site: string) {
    this.host.save((c) => {
      let sheet = c.sheet
      for (const q of open) {
        const raw = answers[q.id]?.trim(); if (!raw) continue
        const v = q.key ? normaliseValue(q.key, raw, parseDate) : null
        if (q.key && v) sheet = addFact(sheet, { key: q.key, value: v.value, source: { kind: 'user' }, status: 'verified', at: new Date().toISOString() })
        else {
          const f = fields.get(q.id)!
          sheet = { ...sheet, custom: { ...sheet.custom, [customKey(f)]: { question: fieldTitle(f), value: raw } } }
          this.deps.learned.put(site, signature(f), { key: null, via: 'applicant' })
        }
      }
      return { ...c, sheet }
    })
  }
  private async attach(o: Observation, f: Field, c: Case, need: (f: Field, key: string | null, error?: string) => void) {
    const title = fieldTitle(f)
    if (f.value) return
    const type = docFor(title) ?? docFor(f.sections[0] ?? ''), doc = c.docs.find((d) => d.type === type || (type === 'hotel' && d.type === 'invitation'))
    if (!doc) { if (f.required) await this.gate('stuck', `The form wants a file: ${title}`, 'Add it under Documents, then press Continue.'); else this.blanks.set(signature(f), blank(f)); return }
    void need
    const buffer = this.host.readDoc(doc.id); if (!buffer) return
    await this.portal.upload(f, { name: doc.name, mimeType: doc.mime, buffer }); this.run.stats.fields++
    this.log(o, f, null, doc.name, 'Your documents', 'lexicon', 0); this.emit()
  }

  /** The only way anything is ever sent: the applicant approves a fingerprint of the exact answers. */
  private async sign(o: Observation, button: Button): Promise<boolean> {
    const facts = withDerived(this.host.case().sheet); let terms: Terms | undefined
    if (this.booking) {
      terms = readTerms(await this.portal.text(), this.booking.checkIn); const no = refuse(terms)
      // Only a page that promises free cancellation, with a date, ever reaches the approval.
      if (no) {
        const back = await this.portal.back(), was = (await this.portal.observe()).url
        await this.human('stuck', 'This booking is not free to cancel', `${no} Clementine did not press "${button.text}"${back ? ' and went back a page' : ''}. Pick a rate with free cancellation.`, o, (n) => n.url !== was); return false
      }
      this.terms = terms
    }
    for (const e of this.run.ledger) if (e.key && facts[e.key]) { const def = FACT_BY_KEY.get(e.key)!; e.stale = !e.parts && def.type !== 'date' && def.type !== 'enum' && def.type !== 'bool' && norm(display(facts[e.key])) !== norm(e.typed) && !(def.type === 'country') }
    const warnings = [...this.run.ledger.filter((e) => e.stale).map((e) => `"${e.question}" was typed as "${e.typed}", but your file has changed since. Stop and run again to correct it.`), ...this.run.ledger.filter((e) => e.note).map((e) => `${e.question}: ${e.note}`)]
    const hash = reqOnly(this.run.ledger)
    if (terms && this.booking!.holdUntil && terms.cancelBy! < this.booking!.holdUntil) warnings.unshift(`Free cancellation ends on ${longDate(terms.cancelBy!)}. A visa decision can take until ${longDate(this.booking!.holdUntil)}.`)
    if (!terms) for (const x of this.host.case().opinion?.items ?? []) warnings.push(`Second opinion: ${x.title}. ${x.detail}`)
    if (terms?.payNow) warnings.unshift('The page says you pay now. You would get the money back only by cancelling in time.')
    const a = this.allowed(terms, warnings) ? { ok: true } : await this.gate('sign', terms ? 'Approve this booking' : 'Review and sign', terms ? `Pressing "${button.text}" makes a real booking in your name.` : `Pressing "${button.text}" sends this. Read every answer. You are responsible for what is declared.`, { sign: { ...(terms ? { terms } : {}), hash, button: button.text, declarations: this.declared.map((d) => d.text), blanks: [...this.blanks.values()], warnings } })
    if (!a.ok) { this.takeWheelAfter(); return false }
    const now = await this.portal.observe()
    if (now.url !== o.url || reqOnly(this.run.ledger) !== hash) return false
    const boxes = now.fields.filter(isDeclaration).filter((f) => this.declared.some((d) => d.text === fieldTitle(f)))
    if (boxes.length) await this.portal.apply(boxes.map((field) => ({ field, action: { type: 'check', on: true } })))
    for (const f of boxes) this.log(now, f, null, 'Ticked', 'Your signature', 'applicant', 0)
    this.declared = []; this.signed = true; return true
  }
  /** Hands-free: is this inside the limits the applicant set beforehand? Any doubt means asking. */
  private allowed(terms: Terms | undefined, warnings: string[]): boolean {
    const auto = this.host.case().auto; if (!auto?.on || this.host.case().opinion?.items.length || warnings.length || this.declared.length) return false
    if (terms) { const m = money(terms.price); if (!m || !m.amount || m.currency !== auto.currency || m.amount > auto.maxPrice || terms.payNow !== false) return false; this.run.unattended = `Booked within your limit of ${auto.currency} ${auto.maxPrice}`; return true }
    if (!auto.send || !this.run.ledger.length || this.run.ledger.some((e) => e.unproved || (!e.key && e.via !== 'applicant' && e.from !== 'Your documents'))) return false
    this.run.unattended = 'Sent hands-free: every answer matched your file'; return true
  }
  private takeWheelAfter() { this.wheel = new Promise((r) => { this.giveBack = r }); this.setState('yours', 'You are in control. Change what you need, then hand back.') }
}

export const friendly = (e: unknown) => {
  const s = String((e as Error)?.message ?? e).split('\n')[0]
  if (/ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_INTERNET/.test(s)) return 'The portal could not be reached. Check the address and your connection.'
  if (/ERR_CERT|SSL/.test(s)) return "The portal's security certificate is not valid. Do not enter your details there."
  if (/Timeout/.test(s)) return 'The portal took too long to answer.'
  if (/Executable doesn't exist|browserType/.test(s)) return 'The browser is not installed. Run: npm run setup'
  return s
}
