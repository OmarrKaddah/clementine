import { randomUUID } from 'node:crypto'
import type { Action, Field, FieldOption } from '../domain/form.ts'
import type { Button, LiveInput, Observation, Portal, Slot, Survey } from './browser.ts'

const SPAN = 100_000
/** What the companion can be asked to do. Page functions are named here, never sent as code. */
export type Order = { op: 'open' | 'goto'; url: string } | { op: 'page'; fn: string; args: unknown[]; frame?: number } | { op: 'back' | 'where' | 'show' | 'done' }
interface Sent { id: string; tab?: number; order: Order }
interface Reply { id: string; ok: boolean; value?: unknown; error?: string }
interface FrameReply { frame: number; url: string; value: any }

/** The line to the companion in the applicant's own Chrome. The companion asks for work and brings back results; nothing is pushed into the browser. */
export class ChromeLink {
  private queue: Sent[] = []
  private open = new Map<string, { yes: (v: unknown) => void; no: (e: Error) => void }>()
  private hungry: ((s: Sent | null) => void) | null = null
  private seen = 0
  /** The companion has asked for work in the last half minute, and may act on sites. */
  get live() { return Date.now() - this.seen < 30_000 }
  async poll(replies: Reply[]): Promise<Sent | null> {
    this.seen = Date.now()
    for (const r of replies) { const w = this.open.get(r.id); this.open.delete(r.id); if (w) r.ok ? w.yes(r.value) : w.no(new Error(r.error || 'Chrome could not do that')) }
    this.hungry?.(null); this.hungry = null
    const next = this.queue.shift(); if (next) return next
    return new Promise((r) => { const t = setTimeout(() => { if (this.hungry === f) this.hungry = null; this.seen = Date.now(); r(null) }, 15_000), f = (s: Sent | null) => { clearTimeout(t); this.seen = Date.now(); r(s) }; this.hungry = f })
  }
  ask<T>(order: Order, tab?: number, ms = 45_000): Promise<T> {
    const s: Sent = { id: randomUUID(), order, ...(tab === undefined ? {} : { tab }) }
    return new Promise<T>((yes, no) => {
      const t = setTimeout(() => { this.open.delete(s.id); this.queue = this.queue.filter((x) => x.id !== s.id); no(new Error('Chrome stopped answering. Check that it is open and the Clementine companion is on.')) }, ms)
      this.open.set(s.id, { yes: (v) => { clearTimeout(t); yes(v as T) }, no: (e) => { clearTimeout(t); no(e) } })
      if (this.hungry) { const f = this.hungry; this.hungry = null; f(s) } else this.queue.push(s)
    })
  }
}

/** One tab in the applicant's own Chrome. It holds their sign-ins and their history, and every check they pass there stays passed. */
export class ChromePage implements Portal {
  status = 200
  readonly blocked = new Set<string>()
  readonly own = true
  private tab = -1
  private at = ''
  private frameUrls: { frame: number; url: string }[] = []
  /** The person used the page themselves. */
  onTouch: () => void = () => {}
  constructor(private link: ChromeLink) {}
  url() { return this.at }
  async goto(url: string) {
    if (!/^https?:\/\//.test(url)) throw new Error('Only http and https addresses can be opened')
    if (this.tab < 0) this.tab = await this.link.ask<number>({ op: 'open', url }, undefined, 60_000); else await this.link.ask({ op: 'goto', url }, this.tab, 60_000)
    await this.settle()
  }
  /** Calls one of the page reader's functions in every frame, or in one. */
  private async every(fn: string, args: unknown[] = [], frame?: number): Promise<FrameReply[]> {
    for (let i = 0; ; i++) {
      try {
        const r = await this.link.ask<{ url: string; touched: boolean; frames: FrameReply[] }>({ op: 'page', fn, args, ...(frame === undefined ? {} : { frame }) }, this.tab)
        this.at = r.url; if (r.touched) this.onTouch(); return r.frames
      } catch (e) { if (i >= 3 || !/frame|navigat|context|No tab|loading/i.test(String(e)) || /No tab/.test(String(e))) throw /No tab/.test(String(e)) ? new Error('The tab was closed') : e; await new Promise((r) => setTimeout(r, 250)) }
    }
  }
  private async one<T>(fn: string, args: unknown[] = [], frame = 0): Promise<T> { const r = await this.every(fn, args, frame); return r[0]?.value as T }
  private host = (u: string) => { try { return new URL(u).host } catch { return '' } }
  private split = (id: number) => ({ frame: this.frameUrls[Math.floor(id / SPAN)]?.frame ?? 0, id: id % SPAN })
  async observe(): Promise<Observation> {
    const all = (await this.every('observe')).filter((f) => f.value).sort((a, b) => a.frame - b.frame), here = this.host(this.at), embedded: string[] = []
    const main = all.find((f) => f.frame === 0); if (!main) throw new Error('The page is still loading')
    const obs = main.value as Observation; this.frameUrls = [{ frame: 0, url: main.url }]
    for (const f of all) {
      if (f.frame === 0) continue; const h = this.host(f.url), v = f.value as Observation
      if (this.blocked.has(h) || (h && h !== here && !v.fields.length) || (!v.fields.length && !v.buttons.length && !v.signals.thanks)) continue
      if (h && h !== here && !embedded.includes(h)) embedded.push(h)
      const i = this.frameUrls.push({ frame: f.frame, url: f.url }) - 1
      v.fields.forEach((x) => obs.fields.push({ ...x, id: x.id + i * SPAN })); v.buttons.forEach((x) => obs.buttons.push({ ...x, id: x.id + i * SPAN }))
      const s = obs.signals, x = v.signals; s.captcha ||= x.captcha; s.password ||= x.password; s.otp ||= x.otp; s.payment ||= x.payment; s.alerts.push(...x.alerts); if (h === here || !h) { s.thanks ||= x.thanks; s.reference ||= x.reference }
      if (x.captchaField >= 0) s.captchaField = x.captchaField + i * SPAN
    }
    return { ...obs, url: this.at, host: here, status: 200, embedded }
  }
  declineCookies = () => this.one<boolean>('declineCookies').then(Boolean).catch(() => false)
  private calm = async (did: boolean, ms = 0) => { if (did) { if (ms) await new Promise((r) => setTimeout(r, ms)); await this.settle() } return did }
  notice = async () => this.calm(!!(await this.one<boolean>('notice').catch(() => false)))
  english = async () => this.calm(!!(await this.one<boolean>('english').catch(() => false)), 400)
  async settle(quiet = 80, max = 5000) { await this.one('settle', [quiet, max]).catch((e) => { if (/closed|stopped answering/.test(String(e))) throw e }) }
  async apply(acts: { field: Field; action: Action }[]) {
    const out: { field: Field; ok: boolean; got: string }[] = []
    for (const [i, list] of Map.groupBy(acts, (a) => Math.floor(a.field.id / SPAN))) {
      const got = (await this.one<(string | null)[]>('apply', [list.map((a) => ({ id: a.field.id % SPAN, action: a.action }))], this.frameUrls[i]?.frame ?? 0)) ?? []
      list.forEach(({ field, action }, k) => {
        const want = action.type === 'option' && field.kind === 'text' ? field.options[action.index].value : action.type === 'text' ? action.value : action.type === 'check' ? String(action.on) : String(action.index), have = got[k] ?? '', bare = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
        out.push({ field, ok: have === want || (action.type === 'text' && bare(have) === bare(want)), got: have })
      })
    }
    return out
  }
  private combo = 0
  async openCombo(field: Field, typed: string): Promise<FieldOption[]> { const s = this.split(field.id); this.combo = s.frame; return ((await this.one<string[]>('openCombo', [s.id, typed], s.frame)) ?? []).map((l) => ({ label: l, value: l })) }
  pickCombo = async (_f: Field, i: number) => !!(await this.one<boolean>('pickCombo', [i], this.combo))
  closeCombo = async () => { await this.one('escape', [], this.combo) }
  async upload(field: Field, file: { name: string; mimeType: string; buffer: Buffer }) { const s = this.split(field.id); await this.one('putFile', [s.id, file.name, file.mimeType, file.buffer.toString('base64')], s.frame) }
  look = async () => (await this.every('print')).map((f) => f.value).join()
  private async changed(was: string) { await this.settle(40); for (let i = 0; i < 16; i++) { if ((await this.look()) !== was) { await this.settle(); return true } await new Promise((r) => setTimeout(r, 40 + i * 15)) } return false }
  private async push(fn: string, id: number, gone: string) {
    const s = this.split(id), was = await this.look(), r = await this.one<string>(fn, [s.id], s.frame)
    if (r === 'gone') throw new Error(gone); if (r === 'covered') throw new Error('Something intercepts pointer events'); return this.changed(was)
  }
  async press(b: Button) { await this.push('pressButton', b.id, `Button "${b.text}" is gone`) }
  async survey(): Promise<Survey> { const v = await this.one<Omit<Survey, 'url'>>('survey'); return { ...v, url: this.at } }
  pressItem = (id: number) => this.push('pressItem', id, 'That item is gone')
  itemAt = async (x: number, y: number) => (await this.one<number>('at', [Math.round(x), Math.round(y)])) ?? -1
  scrollDown = async () => { const r = !!(await this.one<boolean>('scrollDown')); await this.settle(); return r }
  picture = async (): Promise<string> => { throw new Error('No pictures from your own Chrome') }
  async back() { const was = this.at; await this.link.ask({ op: 'back' }, this.tab); await this.settle(); await this.one('print'); return this.at !== was }
  offers = async () => (await this.one<string[]>('offers')) ?? []
  pressOffer = async (i: number) => { await this.push('pressOffer', i, 'That offer is gone') }
  text = async () => (await this.one<string>('words')) ?? ''
  slots = () => this.one<{ slots: Slot[]; next: boolean }>('slots')
  stream = async (_f: (jpeg: Buffer) => void) => {}
  input = async (_i: LiveInput) => {}
  /** Brings the tab to the front when the person is needed. */
  show = async () => { if (this.tab >= 0) await this.link.ask({ op: 'show' }, this.tab).catch(() => {}) }
  pdf = async (): Promise<Buffer | null> => null
  /** The tab stays open: it belongs to the person. */
  async close() { if (this.tab >= 0) await this.link.ask({ op: 'done' }, this.tab, 5000).catch(() => {}); this.tab = -1 }
}
