import { readFileSync } from 'node:fs'
import { mkdirSync, rmSync } from 'node:fs'
import { chromium, type BrowserContext, type CDPSession, type ElementHandle, type Frame, type Page } from 'playwright'
import type { Action, Field, FieldOption } from '../domain/form.ts'

const INPAGE = readFileSync(new URL('./inpage.js', import.meta.url), 'utf8')
const SPAN = 100_000
export interface Button { id: number; text: string; disabled: boolean; submit: boolean; /** Where it leads: a form, a link, or empty when only the page knows. */ to: string }
export interface Signals { captcha: boolean; captchaField: number; password: boolean; otp: boolean; payment: boolean; refused: boolean; /** The site says there is no such page. */ missing?: boolean; /** A security page that is still deciding, or wants a person. */ checking: boolean; reference: string; thanks: boolean; alerts: string[] }
export interface Observation { url: string; host: string; title: string; heading: string; fields: Field[]; buttons: Button[]; signals: Signals; status: number; /** Other addresses embedded in this page that ask for answers. */ embedded: string[] }
export interface Slot { id: number; kind: 'date' | 'time'; raw: string; month: string }
/** One thing on the page that a person could press. */
export interface Item { id: number; role: string; text: string; to: string; download: boolean; state: string; near: string }
export interface Survey { url: string; title: string; items: Item[]; text: string; dialog: string; more: boolean }
export type LiveInput =
  | { t: 'move' | 'down' | 'up'; x: number; y: number }
  | { t: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { t: 'key'; key: string }
  | { t: 'text'; text: string }

/** A page the runner can work on: our own browser, or a tab in the applicant's Chrome. */
export interface Portal {
  status: number; readonly blocked: Set<string>; readonly own?: boolean; onTouch?: () => void
  url(): string; goto(url: string): Promise<void>; observe(): Promise<Observation>; settle(quiet?: number, max?: number): Promise<void>; back(): Promise<boolean>; close(): Promise<void>
  declineCookies(): Promise<boolean>; notice(): Promise<boolean>; english(): Promise<boolean>; text(): Promise<string>; look(): Promise<string>
  apply(acts: { field: Field; action: Action }[]): Promise<{ field: Field; ok: boolean; got: string }[]>
  openCombo(f: Field, typed: string): Promise<FieldOption[]>; pickCombo(f: Field, i: number): Promise<boolean>; closeCombo(): Promise<void>; upload(f: Field, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void>
  press(b: Button): Promise<void>; survey(): Promise<Survey>; pressItem(id: number): Promise<boolean>; itemAt(x: number, y: number): Promise<number>; scrollDown(): Promise<boolean>; picture(): Promise<string>
  offers(): Promise<string[]>; pressOffer(i: number): Promise<void>; stream(f: (jpeg: Buffer) => void): Promise<void>; input(i: LiveInput): Promise<void>; pdf(): Promise<Buffer | null>; show?(): Promise<void>
}
export class PortalPage implements Portal {
  status = 200
  url = () => this.page.url()
  pdf = async () => Buffer.from(await this.page.pdf({ format: 'A4', printBackground: true }))
  close = () => this.page.close()
  private inflight = 0
  constructor(readonly page: Page) {
    page.on('request', (r) => { if (/^(document|xhr|fetch|script)$/.test(r.resourceType())) this.inflight++ })
    const done = (r: { resourceType(): string }) => { if (/^(document|xhr|fetch|script)$/.test(r.resourceType())) this.inflight = Math.max(0, this.inflight - 1) }
    page.on('requestfinished', done); page.on('requestfailed', done)
    page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) this.status = r.status() })
    page.on('dialog', (d) => { void d.dismiss().catch(() => {}) })
  }
  /** http(s) only: an agent holding passport data has no business on file: or chrome: pages. */
  async goto(url: string) {
    if (!/^https?:\/\//.test(url)) throw new Error('Only http and https addresses can be opened')
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 }); await this.settle()
  }
  /** Embedded pages from addresses the applicant turned down. They are neither read nor typed into. */
  readonly blocked = new Set<string>()
  private hostOf = (f: Frame) => { try { return new URL(f.url()).host } catch { return '' } }
  private frames(): Frame[] { return this.page.frames().filter((f) => f === this.page.mainFrame() || (/^https?:|^about:srcdoc/.test(f.url()) && !/recaptcha|hcaptcha|turnstile/.test(f.url()))) }
  private async call<T>(frame: Frame, expr: string): Promise<T> {
    for (let i = 0; ; i++) {
      try { return (await frame.evaluate(`${INPAGE};${expr}`)) as T } catch (e) {
        // The page navigated under us. Wait for the new one and ask again.
        if (i >= 4 || !/context|navigat|detached|destroyed/i.test(String(e))) throw e
        await this.page.waitForLoadState('domcontentloaded').catch(() => {}); await new Promise((r) => setTimeout(r, 60))
      }
    }
  }
  private elem = async (f: Frame, expr: string) => (await f.evaluateHandle(expr)).asElement() as ElementHandle<HTMLElement> | null
  async observe(): Promise<Observation> {
    const main = this.page.mainFrame()
    const obs = await this.call<Omit<Observation, 'url' | 'host' | 'status' | 'embedded'>>(main, 'window.__clem.observe()')
    const frames = this.frames(), here = this.hostOf(main), embedded: string[] = []
    for (let i = 1; i < frames.length; i++) {
      const host = this.hostOf(frames[i]); if (this.blocked.has(host)) continue
      const o = await this.call<typeof obs>(frames[i], 'window.__clem.observe()').catch(() => null)
      if (!o || (!o.fields.length && !o.buttons.length && !o.signals.thanks) || (host && host !== here && !o.fields.length)) continue
      if (host && host !== here && o.fields.length) { if (!(await (await frames[i].frameElement().catch(() => null))?.isVisible().catch(() => false))) continue; if (!embedded.includes(host)) embedded.push(host) }
      o.fields.forEach((f) => obs.fields.push({ ...f, id: f.id + i * SPAN })); o.buttons.forEach((b) => obs.buttons.push({ ...b, id: b.id + i * SPAN }))
      const s = obs.signals, x = o.signals
      s.captcha ||= x.captcha; s.password ||= x.password; s.otp ||= x.otp; s.payment ||= x.payment; s.alerts.push(...x.alerts); if (host === here || !host) { s.thanks ||= x.thanks; s.reference ||= x.reference }
      if (x.captchaField >= 0) s.captchaField = x.captchaField + i * SPAN
    }
    const url = this.page.url()
    if ((this.status === 403 || this.status === 429) && !obs.signals.checking) obs.signals.refused = true
    return { ...obs, url, host: new URL(url).host, status: this.status, embedded }
  }
  declineCookies = () => this.call<boolean>(this.page.mainFrame(), 'window.__clem.declineCookies()').catch(() => false)
  async settle(quiet = 60, max = 6000) {
    const until = Date.now() + max
    await this.page.waitForLoadState('domcontentloaded').catch(() => {})
    do {
      await this.call(this.page.mainFrame(), `window.__clem.settle(${quiet}, ${Math.max(100, until - Date.now())})`).catch(() => {})
      if (this.inflight === 0) return
      await new Promise((r) => setTimeout(r, 25))
    } while (Date.now() < until)
    this.inflight = 0
  }
  // A text box with a suggestion list holds the suggestion itself, not its position.
  private expected = (f: Field, a: Action) => (a.type === 'option' && f.kind === 'text' ? f.options[a.index].value : a.type === 'text' ? a.value : a.type === 'check' ? String(a.on) : String(a.index))
  /** One round trip for the page. Whatever did not hold is retyped with real key presses, then read back again. */
  async apply(acts: { field: Field; action: Action }[]): Promise<{ field: Field; ok: boolean; got: string }[]> {
    const out: { field: Field; ok: boolean; got: string }[] = []
    const frames = this.frames()
    const byFrame = Map.groupBy(acts, (a) => Math.floor(a.field.id / SPAN))
    for (const [fi, list] of byFrame) {
      const frame = frames[fi]; if (!frame) continue
      const payload = JSON.stringify(list.map((a) => ({ id: a.field.id % SPAN, action: a.action })))
      const got = await this.call<(string | null)[]>(frame, `window.__clem.apply(${payload})`)
      for (let i = 0; i < list.length; i++) {
        const { field, action } = list[i], want = this.expected(field, action)
        let have = got[i]
        if (have !== null && have !== want && action.type === 'text') {
          const h = (await this.elem(frame, `window.__clem.el(${field.id % SPAN})`))
          if (h) { await h.click({ timeout: 2000 }).catch(() => {}); await this.page.keyboard.press('ControlOrMeta+A'); await this.page.keyboard.type(want); await this.page.keyboard.press('Tab'); have = await h.evaluate((e) => (e as HTMLInputElement).value) }
        }
        const same = have === want || (action.type === 'text' && (have ?? '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() === want.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase())
        out.push({ field, ok: same, got: have ?? '' })
      }
    }
    return out
  }
  /** Custom dropdowns only reveal their options once opened. */
  async openCombo(field: Field, typed: string): Promise<FieldOption[]> {
    const frame = this.frames()[Math.floor(field.id / SPAN)]
    const h = (await this.elem(frame, `window.__clem.el(${field.id % SPAN})`)); if (!h) return []
    await h.click({ timeout: 3000 }); await frame.locator('[role=option]:visible').first().waitFor({ timeout: 700 }).catch(() => {})
    await this.settle(40, 1500)
    let opts = await this.comboOptions(frame)
    if (!opts.length && (await h.evaluate((e) => e.tagName === 'INPUT'))) { await this.page.keyboard.type(typed.slice(0, 12)); await this.settle(120, 3000); opts = await this.comboOptions(frame) }
    return opts
  }
  private comboOptions = (frame: Frame) => frame.locator('[role=option]:visible').allInnerTexts().then((t) => t.map((x) => ({ label: x.trim(), value: x.trim() })))
  async pickCombo(field: Field, index: number) { const frame = this.frames()[Math.floor(field.id / SPAN)]; const o = frame.locator('[role=option]:visible').nth(index), want = (await o.innerText()).trim(); await o.click(); await this.settle(40, 1500); const h = await this.elem(frame, `window.__clem.el(${field.id % SPAN})`); if (!h) return true; const has = (await h.evaluate((e) => ((e as HTMLInputElement).value ?? '') || e.innerText || '')).trim(); return !has || has.includes(want) || want.includes(has) }
  closeCombo = () => this.page.keyboard.press('Escape')
  async upload(field: Field, file: { name: string; mimeType: string; buffer: Buffer }) {
    const h = await this.elem(this.frames()[Math.floor(field.id / SPAN)], `window.__clem.el(${field.id % SPAN})`)
    if (h) await h.setInputFiles(file)
  }
  async press(b: Button) {
    const h = await this.elem(this.frames()[Math.floor(b.id / SPAN)], `window.__clem.button(${b.id % SPAN})`)
    if (!h) throw new Error(`Button "${b.text}" is gone`)
    const main = this.page.mainFrame(), frame = this.frames()[Math.floor(b.id / SPAN)], look = () => this.call<string>(frame.isDetached() ? main : frame, 'window.__clem.print()').catch(() => ''), was = await look()
    await h.click({ timeout: 4000 }); await this.settle(30)
    // Some portals answer first and draw the next page a moment later.
    let late = 0; while (late < 14 && (await look()) === was) await new Promise((r) => setTimeout(r, 25 + late++ * 12))
    if (late) await this.settle()
  }
  /** Everything pressable, on this page and on pages of the same address inside it. */
  async survey(): Promise<Survey> {
    const main = this.page.mainFrame(), frames = this.frames(), s = await this.call<Omit<Survey, 'url'>>(main, 'window.__clem.survey()')
    if (!s.dialog) for (let i = 1; i < frames.length; i++) {
      if (this.hostOf(frames[i]) && this.hostOf(frames[i]) !== this.hostOf(main)) continue
      const x = await this.call<Omit<Survey, 'url'>>(frames[i], 'window.__clem.survey()').catch(() => null); if (!x) continue
      x.items.forEach((t) => s.items.push({ ...t, id: t.id + i * SPAN })); s.text += ` ${x.text}`; s.dialog ||= x.dialog
    }
    return { ...s, url: this.page.url() }
  }
  /** Presses one item and says whether the page changed. */
  async pressItem(id: number): Promise<boolean> {
    const frame = this.frames()[Math.floor(id / SPAN)], h = frame && (await this.elem(frame, `window.__clem.item(${id % SPAN})`)); if (!h) throw new Error('That item is gone')
    const was = await this.look(); await h.click({ timeout: 4000 }); return this.changed(was)
  }
  itemAt = (x: number, y: number) => this.call<number>(this.page.mainFrame(), `window.__clem.at(${Math.round(x)}, ${Math.round(y)})`).catch(() => -1)
  async scrollDown(): Promise<boolean> { const y = () => this.page.evaluate('scrollY'), was = await y(); await this.page.evaluate('scrollBy(0, innerHeight * 0.8)'); await this.settle(); return (await y()) !== was }
  notice = async () => { const did = await this.call<boolean>(this.page.mainFrame(), 'window.__clem.notice()').catch(() => false); if (did) await this.settle(); return did }
  english = async () => { const did = await this.call<boolean>(this.page.mainFrame(), 'window.__clem.english()').catch(() => false); if (did) { await new Promise((r) => setTimeout(r, 400)); await this.settle() } return did }
  look = async () => { let s = ''; for (const f of this.frames()) s += await this.call<string>(f, "window.__clem.print() + document.querySelectorAll('[aria-expanded=true],[open],[aria-selected=true]').length").catch(() => ''); return s }
  async changed(was: string): Promise<boolean> { await this.settle(30); for (let i = 0; i < 14; i++) { if ((await this.look()) !== was) { await this.settle(); return true } await new Promise((r) => setTimeout(r, 25 + i * 12)) } return false }
  /** A picture for a model that can see. Every box a person can type in is covered. */
  async picture(): Promise<string> { return (await this.page.screenshot({ type: 'jpeg', quality: 60, mask: this.frames().map((f) => f.locator('input,textarea,select,[role=combobox]')), maskColor: '#888888' })).toString('base64') }
  async back(): Promise<boolean> { const was = this.page.url(); await this.page.goBack({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => null); if (!/^http/.test(this.page.url())) await this.page.goForward({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => null); await this.settle(); return this.page.url() !== was }
  offers() { return this.call<string[]>(this.page.mainFrame(), 'window.__clem.offers()') }
  async pressOffer(i: number) { const h = await this.elem(this.page.mainFrame(), `window.__clem.offer(${i})`); if (!h) throw new Error('That offer is gone'); await h.click({ timeout: 8000 }); await this.settle() }
  /** What a visitor reads on the page. */
  text() { return this.call<string>(this.page.mainFrame(), '(document.body ? document.body.innerText : "").slice(0, 60000)') }
  slots() { return this.call<{ slots: Slot[]; next: boolean }>(this.page.mainFrame(), 'window.__clem.slots()') }
  async pressSlot(id: number) { const h = await this.elem(this.page.mainFrame(), `window.__clem.slot(${id})`); if (!h) throw new Error('Slot is gone'); await h.click({ timeout: 5000 }); await this.settle() }
  async nextMonth() { const ok = await this.call<boolean>(this.page.mainFrame(), 'window.__clem.nextMonth()'); await this.settle(); return ok }

  private cdp: CDPSession | null = null
  /** Streams the page as JPEG frames. Chrome only sends a frame when something changed. */
  async stream(onFrame: (jpeg: Buffer) => void) {
    if (this.cdp) return
    this.cdp = await this.page.context().newCDPSession(this.page)
    this.cdp.on('Page.screencastFrame', (f) => { onFrame(Buffer.from(f.data, 'base64')); void this.cdp?.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 860, everyNthFrame: 1 })
  }
  async stopStream() { await this.cdp?.detach().catch(() => {}); this.cdp = null }
  async input(i: LiveInput) {
    const { mouse, keyboard } = this.page
    switch (i.t) {
      case 'key': return keyboard.press(i.key)
      case 'text': return keyboard.insertText(i.text)
      case 'wheel': await mouse.move(i.x, i.y); return mouse.wheel(i.dx, i.dy)
      default: await mouse.move(i.x, i.y); if (i.t === 'down') await mouse.down(); if (i.t === 'up') await mouse.up()
    }
  }
}

export const VIEWPORT = { width: 1280, height: 860 }
/** One Chromium profile per case, so a sign-in the applicant made yesterday still holds and cases never mix. */
export class BrowserHost {
  private contexts = new Map<string, Promise<BrowserContext>>()
  constructor(private dir: string, private headless = true) {}
  private context(caseId: string) {
    let c = this.contexts.get(caseId)
    if (!c) {
      const profile = `${this.dir}/${caseId}`; mkdirSync(profile, { recursive: true, mode: 0o700 })
      const launch = (extra: object) => chromium.launchPersistentContext(profile, { headless: this.headless, viewport: VIEWPORT, acceptDownloads: false, ...extra })
      const missing = (e: unknown) => /Executable doesn't exist|is not found at/.test(String(e))
      // Prefer the bundled Chromium, then a Chrome or Edge that is already on this computer.
      c = process.env.CLEMENTINE_CHROMIUM ? launch({ executablePath: process.env.CLEMENTINE_CHROMIUM }) : launch({}).catch((e) => { if (missing(e)) return launch({ channel: 'chrome' }).catch((x) => { if (missing(x)) return launch({ channel: 'msedge' }).catch(() => { throw e }); throw x }); throw e })
      this.contexts.set(caseId, c)
      c.then((x) => x.on('close', () => this.contexts.delete(caseId)), () => this.contexts.delete(caseId))
    }
    return c
  }
  async open(caseId: string) { return new PortalPage(await (await this.context(caseId)).newPage()) }
  /** Prints a page of our own making. It uses its own browser, so it never sees a portal's session. */
  async print(html: string): Promise<Buffer> {
    const o = process.env.CLEMENTINE_CHROMIUM ? { executablePath: process.env.CLEMENTINE_CHROMIUM } : {}, b = await chromium.launch(o).catch(() => chromium.launch({ channel: 'chrome' })).catch(() => chromium.launch({ channel: 'msedge' }))
    try { const p = await b.newPage({ javaScriptEnabled: false }); await p.setContent(html); return Buffer.from(await p.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })) } finally { await b.close() }
  }
  /** Deleting an application also deletes its browser profile, sign-ins included. */
  async forget(caseId: string) { await this.contexts.get(caseId)?.then((c) => c.close()).catch(() => {}); this.contexts.delete(caseId); rmSync(`${this.dir}/${caseId}`, { recursive: true, force: true, maxRetries: 3 }) }
  /** Signs out of every portal by throwing the browser profiles away. */
  async forgetAll() { await this.close(); this.contexts.clear(); rmSync(this.dir, { recursive: true, force: true, maxRetries: 3 }) }
  async close() { await Promise.all([...this.contexts.values()].map((c) => c.then((x) => x.close()).catch(() => {}))) }
}
