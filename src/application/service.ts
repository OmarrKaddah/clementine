import { dueReminders, tripNeeds, type Booking } from '../domain/bookings.ts'
import { longDate } from '../domain/calendar.ts'
import { paperHtml, type PaperKind } from '../domain/papers.ts'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { audit, missingFacts } from '../domain/audit.ts'
import type { Auto, Case, CaseDoc, Watch, Run } from '../domain/case.ts'
import { parseDate } from '../domain/dates.ts'
import { classify, extract, type DocType } from '../domain/documents.ts'
import { FACTS, FACT_BY_KEY, addFact, conflicts, emptySheet, removeDocumentFacts, withDerived, type Fact } from '../domain/facts.ts'
import { PackSchema, type Pack } from '../domain/packs.ts'
import { display, normaliseValue } from '../domain/resolve.ts'
import { ChromeLink, ChromePage } from '../infrastructure/chrome.ts'
import type { BrowserHost, LiveInput, Portal } from '../infrastructure/browser.ts'
import { readDocument, warmOcr } from '../infrastructure/documents.ts'
import { fileHash, secondOpinion } from './opinion.ts'
import { isArabic, translate, translationHtml, type TranslatedLine } from './translate.ts'
import { veil, type Route } from './pilot.ts'
import { OpenAiCompatible, isLocalUrl, type Llm } from '../infrastructure/llm.ts'
import { fillPdfForm } from '../infrastructure/pdfform.ts'
import { PhoneReplies } from '../infrastructure/telegram.ts'
import { send, type Channel, type Notice } from '../infrastructure/notify.ts'
import type { Vault } from '../infrastructure/vault.ts'
import { customKey, pickFor, planPage } from './companion.ts'
import { fieldTitle, type Field } from '../domain/form.ts'
import { converse } from './assistant.ts'
import { readWithModel } from './reading.ts'
import { LocalModel } from '../infrastructure/localmodel.ts'
import { openBackup, packBackup } from '../infrastructure/vault.ts'
import { Gates, type Answer } from './gates.ts'
import { DEFAULT_SETTINGS, type AppEvent, type Deps, type Learned, type Settings } from './ports.ts'
import { Runner, friendly } from './runner.ts'
import { MIN_MINUTES, Watcher } from './watcher.ts'

export class UserError extends Error {}
const shown = (f: Fact) => (FACT_BY_KEY.get(f.key)?.type === 'date' ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(Date.parse(String(f.value))) : display(f))
const MAX_FILE = 20 << 20

export class Service {
  readonly events = new EventEmitter()
  readonly gates: Gates
  readonly packs: Pack[]
  private cases = new Map<string, Case>()
  private runners = new Map<string, { runner: Runner; portal: Portal }>()
  /** The applicant's own Chrome, when its companion is connected. */
  readonly chrome = new ChromeLink()
  private watchers = new Map<string, Watcher>()
  private frames = new Map<string, Buffer>()
  private roll = new Map<string, Buffer[]>()
  private settingsNow: Settings
  private learnedNow: Learned
  private routesNow: Record<string, Record<string, Route[]>>
  private model: Llm | null = null
  private clock: NodeJS.Timeout
  /** The free model on this computer. */
  readonly local: LocalModel
  private deps: Deps
  constructor(private vault: Vault, private browsers: BrowserHost, packDir: string, private opts: { sandboxUrl?: string; minute?: number; telegramApi?: string; local?: LocalModel } = {}) {
    this.local = opts.local ?? new LocalModel(join(vault.dir, '..', 'models')); this.local['changed'] = () => this.events.emit('event', { type: 'local' } satisfies AppEvent)
    this.packs = readdirSync(packDir).filter((f) => f.endsWith('.json')).map((f) => {
      const r = PackSchema.safeParse(JSON.parse(readFileSync(join(packDir, f), 'utf8')))
      if (!r.success) throw new Error(`packs/${f} is not valid: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`)
      return r.data
    }).sort((a, b) => Number(a.practice ?? false) - Number(b.practice ?? false))
    this.settingsNow = { ...DEFAULT_SETTINGS, ...(vault.read<Settings>('settings') ?? {}) }
    this.learnedNow = vault.read<Learned>('learned') ?? {}
    this.routesNow = vault.read<Record<string, Record<string, Route[]>>>('routes') ?? {}
    this.connect()
    const emit = (e: AppEvent) => { this.events.emit('event', e) }
    const notify = (n: Notice) => { for (const c of this.settingsNow.channels) if (!(n.question && c.replies)) void send(c as Channel, n).catch((e) => console.error(`Notification failed: ${friendly(e)}`)) }
    this.deps = {
      emit, notify, llm: () => this.model, settings: () => this.settingsNow, visa: (c) => this.pack(c).name, hosts: (c) => this.pack(c).hosts ?? [],
      learned: { get: (s, k) => this.learnedNow[s]?.[k], put: (s, k, v) => { (this.learnedNow[s] ??= {})[k] = v; this.vault.write('learned', this.learnedNow) } },
      routes: {
        get: (s, k) => this.routesNow[s]?.[k] ?? [],
        add: (s, k, v) => { const r = (this.routesNow[s] ??= {}); r[k] = [v, ...(r[k] ?? []).filter((x) => x.text !== v.text)].slice(0, 8); this.vault.write('routes', this.routesNow) },
        later: (s, k, text) => { const r = this.routesNow[s]; if (r?.[k]) { r[k] = [...r[k].filter((x) => x.text !== text), ...r[k].filter((x) => x.text === text)]; this.vault.write('routes', this.routesNow) } },
      },
    }
    this.gates = new Gates({ emit, notify })
    this.events.on('event', (e: AppEvent) => { if (e.type === 'gate' || e.type === 'gate-closed') for (const p of this.phones) void p.look() })
    this.connectPhones()
    for (const id of vault.list('cases')) { const c = vault.read<Case>(`cases/${id}`); if (c) { if (c.lastRun && ['running', 'waiting', 'yours'].includes(c.lastRun.state)) c.lastRun = { ...c.lastRun, state: 'stopped', now: 'Stopped when Clementine closed' }; if (this.opts.sandboxUrl && this.packs.find((p) => p.id === c.packId)?.practice) c.portalUrl = c.portalUrl.replace(/^http:\/\/127\.0\.0\.1:\d+/, this.opts.sandboxUrl); this.cases.set(id, c) } }
    this.clock = setInterval(() => this.remind(), 36e5); this.clock.unref(); this.remind()
    for (const c of this.cases.values()) if (c.watch?.state === 'watching' || c.watch?.state === 'found') this.startWatcher(c.id, c.watch)
  }
  private connect() { const m = this.settingsNow.model; this.model = m?.preset === 'builtin' ? (this.local.view().model ? this.local.asLlm : null) : m?.baseUrl && m.model ? new OpenAiCompatible(m) : null }
  /** Gets the free model and switches to it once it runs. Progress goes out as `local` events. */
  getLocal(id: string) {
    const v = this.local.view(); if (['engine', 'download', 'checking', 'starting'].includes(v.phase)) throw new UserError('It is already on its way')
    void this.local.install(id).then(() => { if (this.local.view().phase === 'ready') this.setSettings({ model: { preset: 'builtin', baseUrl: 'builtin', model: id } }) }).catch((e) => console.error(`Free model: ${friendly(e)}`))
    return this.local.view()
  }
  async dropLocal() { await this.local.remove(); if (this.settingsNow.model?.preset === 'builtin') this.setSettings({ model: null }); return this.local.view() }

  // Your data --------------------------------------------------------------------------------------------------------
  backup(passphrase: string) {
    if (passphrase.length < 8) throw new UserError('Use at least 8 characters'); const out: Record<string, string> = {}
    for (const c of this.cases.values()) { out[`cases/${c.id}`] = Buffer.from(JSON.stringify(c)).toString('base64'); for (const d of c.docs) for (const k of ['docs', 'texts', 'translations']) { const b = this.vault.readBytes(`${k}/${d.id}`); if (b) out[`${k}/${d.id}`] = b.toString('base64') } }
    return packBackup(out, passphrase)
  }
  /** Adds the applications in a backup. One that is already here is left as it is. */
  restore(data: Buffer, passphrase: string) {
    let all: Record<string, string>; try { all = openBackup(data, passphrase) } catch (e) { throw new UserError((e as Error).message) }
    let added = 0, kept = 0
    for (const [k, v] of Object.entries(all)) {
      if (!/^cases\/\w+$/.test(k)) continue; const c = JSON.parse(Buffer.from(v, 'base64').toString()) as Case
      if (this.cases.has(c.id)) { kept++; continue } if (!this.packs.some((p) => p.id === c.packId)) continue
      for (const d of c.docs) for (const f of ['docs', 'texts', 'translations']) { const b = all[`${f}/${d.id}`]; if (b && /^\w+$/.test(d.id)) this.vault.writeBytes(`${f}/${d.id}`, Buffer.from(b, 'base64')) }
      // Nothing starts by itself after a restore.
      const { watch: _w, auto: _a, ...still } = c; this.put(still as Case); added++
    }
    return { added, kept }
  }
  passphrase(old: string, next: string) {
    if (this.vault.hasPassphrase && !this.vault.opens(old)) throw new UserError('The current passphrase is not right')
    if (next && next.length < 8) throw new UserError('Use at least 8 characters'); this.vault.setPassphrase(next || null); return { on: this.vault.hasPassphrase }
  }
  get hasPassphrase() { return this.vault.hasPassphrase }
  signOut() { if ([...this.runners.values()].some((r) => ['running', 'waiting', 'yours'].includes(r.runner.run.state))) throw new UserError('Stop the running application first'); this.runners.clear(); return this.browsers.forgetAll() }
  async wipe() { for (const id of [...this.cases.keys()]) { this.stop(id); this.remove(id) } await this.browsers.forgetAll(); for (const k of ['learned', 'routes', 'companion', 'settings']) this.vault.remove(k); this.learnedNow = {}; this.routesNow = {}; this.setSettings({ ...DEFAULT_SETTINGS }) }
  /** Replaces anything personal in text that is about to be shown for sharing. */
  scrub(text: string) { const own = [...this.cases.values()].flatMap((c) => Object.values(c.sheet.facts).map((f) => String(f.value))); return veil(text, own).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\b[A-Z]{0,2}\d{6,}\b/g, '[number]') }

  private phones: PhoneReplies[] = []
  private connectPhones() {
    for (const p of this.phones) p.halt()
    this.phones = this.settingsNow.channels.filter((c) => c.kind === 'telegram' && c.replies && c.token && c.chatId).map((c) => {
      const p = new PhoneReplies({ token: c.token!, chatId: c.chatId! }, {
        questions: () => this.gates.list().filter((g) => g.type === 'question'),
        answer: (id, answers) => this.answer(id, { ok: true, answers }),
        check: (f, v) => (f.key && !f.options.length && !normaliseValue(f.key, v, parseDate) ? `"${v}" does not fit this question.` : null),
        status: () => { const live = [...this.runners.entries()].filter(([id, r]) => this.cases.has(id) && ['running', 'waiting', 'yours'].includes(r.runner.run.state)); return live.length ? live.map(([id, r]) => `${this.get(id).title}: ${r.runner.run.now}`).join('\n') : 'Nothing is running.' },
      }, this.opts.telegramApi)
      p.start(); return p
    })
  }

  // Settings ---------------------------------------------------------------------------------------------------------
  settings() { const s = this.settingsNow; return { ...s, model: s.model && { ...s.model, apiKey: s.model.apiKey ? 'saved' : undefined, local: s.model.preset === 'builtin' || isLocalUrl(s.model.baseUrl) }, channels: s.channels.map((c) => ({ ...c, token: c.token ? 'saved' : undefined })) } }
  setSettings(p: Partial<Settings>) {
    const old = this.settingsNow, next = { ...old, ...p }
    if (next.model && next.model.apiKey === 'saved') next.model = { ...next.model, apiKey: old.model?.apiKey }
    next.channels = next.channels.map((c, i) => (c.token === 'saved' ? { ...c, token: old.channels[i]?.token } : c))
    next.pace = Math.max(0, Math.min(1500, next.pace | 0))
    this.settingsNow = next; this.vault.write('settings', next); this.connect(); if (JSON.stringify(old.channels) !== JSON.stringify(next.channels)) this.connectPhones(); this.deps.emit({ type: 'settings' }); return this.settings()
  }
  async testModel() {
    if (!this.model) throw new UserError('Choose a model first')
    const t = performance.now()
    const r = await this.model.json<{ key: string }>('You match form fields to facts.', 'Field: "Nom de famille". Which key fits: "surname", "city" or "phone"?', { type: 'object', additionalProperties: false, required: ['key'], properties: { key: { type: 'string', enum: ['surname', 'city', 'phone'] } } }, { maxTokens: 200 }).catch((e) => { throw new UserError(`The model did not answer. ${friendly(e)}`) })
    return { ok: r.key === 'surname', ms: Math.round(performance.now() - t) }
  }

  // Cases ------------------------------------------------------------------------------------------------------------
  list = () => [...this.cases.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((c) => this.view(c))
  get(id: string) { const c = this.cases.get(id); if (!c) throw new UserError('No such application'); return c }
  pack = (c: Case) => { const p = this.packs.find((x) => x.id === c.packId); if (!p) throw new UserError(`The rules for "${c.packId}" are not installed`); return p }
  view(c: Case) {
    const pack = this.pack(c), { sheet, ...rest } = c
    return { ...rest, ...(c.opinion ? { opinion: { ...c.opinion, stale: c.opinion.hash !== fileHash(c) } } : {}), trip: this.needs(c), facts: Object.fromEntries(Object.entries(withDerived(sheet)).map(([k, f]) => [k, { ...f, shown: shown(f) }])), custom: sheet.custom, conflicts: conflicts(sheet).map((c) => ({ key: c.key, options: c.options.map((o) => ({ ...o, shown: shown(o) })) })), findings: audit(pack, sheet, c.docs), missing: missingFacts(pack, sheet) }
  }
  create(packId: string, title?: string, portalUrl?: string) {
    warmOcr()
    const pack = this.packs.find((p) => p.id === packId); if (!pack) throw new UserError('Choose a visa')
    const c: Case = { id: randomUUID().slice(0, 8), title: title?.trim() || pack.name, packId, portalUrl: this.address(portalUrl || pack.portals[0]?.url || ''), createdAt: new Date().toISOString(), sheet: emptySheet(), docs: [], notes: [] }
    if (pack.covers.length === 1) c.sheet = addFact(c.sheet, { key: 'trip.destination', value: pack.covers[0], source: { kind: 'user' }, status: 'verified', at: c.createdAt })
    return this.put(c)
  }
  private address(u: string) { const x = u.replace(/^sandbox:/, this.opts.sandboxUrl ?? 'sandbox:'); if (x && !/^(https?:\/\/|sandbox:)/.test(x)) throw new UserError('The portal address must start with https://'); return x }
  private put(c: Case) { this.cases.set(c.id, c); this.vault.write(`cases/${c.id}`, c); const v = this.view(c); this.deps.emit({ type: 'case', case: v as never }); return v }
  private change = (id: string, f: (c: Case) => Case) => this.put(f(this.get(id)))
  update(id: string, p: { title?: string; portalUrl?: string }) { return this.change(id, (c) => ({ ...c, ...(p.title?.trim() ? { title: p.title.trim() } : {}), ...(p.portalUrl !== undefined ? { portalUrl: this.address(p.portalUrl.trim()) } : {}) })) }
  /** A new application for someone on the same trip: same dates, same place to stay, same home. Nothing about the person is carried over. */
  companion(id: string, title: string) {
    const c = this.get(id), v = this.create(c.packId, title.trim() || 'Travelling with ' + c.title, c.portalUrl), docs: CaseDoc[] = [], ids = new Map<string, string>()
    for (const d of c.docs.filter((x) => x.type === 'hotel' || x.type === 'flight' || x.type === 'invitation')) { const data = this.vault.readBytes(`docs/${d.id}`); if (!data) continue; const n = randomUUID().slice(0, 8); ids.set(d.id, n); this.vault.writeBytes(`docs/${n}`, data); docs.push({ ...d, id: n }) }
    return this.change(v.id, (x) => {
      let sheet = x.sheet
      for (const f of Object.values(c.sheet.facts)) {
        if (!/^(trip\.|stay\.|contact\.(addressLine|street|houseNumber|city|postalCode|country))/.test(f.key)) continue
        if (f.source.kind === 'document' && !ids.has(f.source.docId)) continue
        sheet = addFact(sheet, f.source.kind === 'document' ? { ...f, source: { ...f.source, docId: ids.get(f.source.docId)! } } : f)
      }
      return { ...x, sheet, docs }
    })
  }
  /** Fills a PDF version of the form. The result stays in memory until it is downloaded. */
  private paper = new Map<string, Uint8Array>()
  async fillPaper(id: string, data: Buffer) {
    const c = this.get(id); if (data.subarray(0, 5).toString() !== '%PDF-') throw new UserError('Choose the PDF version of the form')
    const r = await fillPdfForm(new Uint8Array(data), c.sheet).catch((e) => { throw new UserError((e as Error).message) }); this.paper.set(id, r.pdf); return { filled: r.filled, left: r.left }
  }
  paperOf(id: string) { const p = this.paper.get(id); if (!p) throw new UserError('Fill the form again. It is not kept after Clementine closes.'); return Buffer.from(p) }
  /** A key for the Chrome companion. It can list applications and fill a page, and nothing else. */
  companionKey() { let k = this.vault.read<string>('companion'); if (!k) { k = randomUUID().replaceAll('-', ''); this.vault.write('companion', k) } return k }
  planPage(id: string, p: { url: string; fields: Field[]; captchaField: number }) {
    if (!/^https?:\/\//.test(p.url) || !Array.isArray(p.fields) || p.fields.length > 600) throw new UserError('This page cannot be read')
    return planPage(this.get(id), p.url, p.fields, p.captchaField, this.deps)
  }
  pickFor(id: string, p: { key: string | null; want: string; labels: string[] }) { return { index: pickFor(this.get(id), p.key, String(p.want), Array.isArray(p.labels) ? p.labels : []) } }
  /** Keeps answers given in the companion, as facts where the question is known and as this form's own questions where it is not. */
  answerPage(id: string, items: { field: Field; key: string | null; value: string }[]) {
    const facts = Object.fromEntries(items.filter((x) => x.key).map((x) => [x.key!, x.value])), { errors } = this.setFacts(id, facts)
    this.change(id, (c) => ({ ...c, sheet: { ...c.sheet, custom: { ...c.sheet.custom, ...Object.fromEntries(items.filter((x) => !x.key && x.value.trim()).map((x) => [customKey(x.field), { question: fieldTitle(x.field), value: x.value.trim() }])) } } }))
    return { errors }
  }
  remove(id: string) { const c = this.get(id); this.stop(id); this.watchers.get(id)?.halt(); this.watchers.delete(id); c.docs.forEach((d) => this.vault.remove(`docs/${d.id}`)); this.vault.remove(`cases/${id}`); this.cases.delete(id); this.runners.delete(id); this.frames.delete(id); this.roll.delete(id); void this.browsers.forget(id); this.deps.emit({ type: 'case-removed', id }) }

  setFacts(id: string, values: Record<string, string | boolean | number>) {
    const bad: Record<string, string> = {}
    const v = this.change(id, (c) => {
      let sheet = c.sheet
      for (const [key, raw] of Object.entries(values)) {
        const def = FACT_BY_KEY.get(key); if (!def) { bad[key] = 'Unknown detail'; continue }
        if (raw === '') { const { [key]: _f, ...facts } = sheet.facts, { [key]: _c, ...candidates } = sheet.candidates; sheet = { ...sheet, facts, candidates }; continue }
        const n = normaliseValue(key, raw, parseDate); if (!n) { bad[key] = `"${raw}" is not a valid ${def.label.toLowerCase()}`; continue }
        sheet = addFact(sheet, { key, value: n.value, source: { kind: 'user' }, status: 'verified', at: new Date().toISOString() })
      }
      return { ...c, sheet }
    })
    return { case: v, errors: bad }
  }

  // Documents --------------------------------------------------------------------------------------------------------
  async addDocument(id: string, name: string, mime: string, data: Buffer, type?: DocType) {
    this.get(id)
    if (!data.length) throw new UserError('That file is empty')
    if (data.length > MAX_FILE) throw new UserError('Files can be up to 20 MB')
    const read = await readDocument(data).catch(() => { throw new UserError(`${name} could not be opened. Use a PDF, PNG or JPEG.`) })
    const kind = type ?? classify(read.text, read.image), docId = randomUUID().slice(0, 8), who = { id: docId, name }
    const { facts, notes } = extract(read.text, kind, who)
    if (this.model) try { facts.push(...(await readWithModel(this.model, read.text, kind, who, facts))) } catch (e) { notes.push(`The model could not read this document. ${friendly(e)}`) }
    if (read.method === 'none') notes.push('This file type cannot be read. It will be uploaded as it is.')
    else if (!facts.length && kind !== 'photo') notes.push('No details were found in this file. Check that its type is right, or type the details yourself.')
    this.vault.writeBytes(`docs/${docId}`, data); this.vault.write(`texts/${docId}`, read.text); const arabic = kind !== 'passport' && isArabic(read.text)
    if (arabic) { const i = notes.findIndex((n) => n.startsWith('No details were found')); if (i >= 0) notes.splice(i, 1) }
    const doc: CaseDoc = { id: docId, name, mime, bytes: data.length, type: kind, method: read.method, notes, addedAt: new Date().toISOString(), ...(arabic ? { arabic } : {}), ...(read.image ? { image: read.image } : {}) }
    const replaced = this.get(id).docs.filter((d) => d.type === kind && kind !== 'other' && kind !== 'bank')
    this.change(id, (c) => {
      let sheet = c.sheet; for (const d of replaced) sheet = removeDocumentFacts(sheet, d.id)
      for (const f of facts) sheet = addFact(sheet, f)
      return { ...c, sheet, docs: [...c.docs.filter((d) => !replaced.includes(d)), doc] }
    })
    replaced.forEach((d) => this.forgetDoc(d.id))
    return { doc, facts: facts.length, case: this.view(this.get(id)) }
  }
  document(id: string, docId: string) { const d = this.get(id).docs.find((x) => x.id === docId), data = d && this.vault.readBytes(`docs/${docId}`); if (!d || !data) throw new UserError('No such document'); return { doc: d, data } }
  private forgetDoc(docId: string) { for (const k of ['docs', 'texts', 'translations']) this.vault.remove(`${k}/${docId}`) }
  removeDocument(id: string, docId: string) { this.forgetDoc(docId); return this.change(id, (c) => ({ ...c, sheet: removeDocumentFacts(c.sheet, docId), docs: c.docs.filter((d) => d.id !== docId) })) }

  /** Puts an Arabic document into English, line by line, and reads the details from the English. Names never come from here. */
  async translateDocument(id: string, docId: string) {
    const c = this.get(id), d = c.docs.find((x) => x.id === docId); if (!d) throw new UserError('No such document')
    if (!this.model) throw new UserError('Translating needs a model. Choose one in Settings.')
    const text = this.vault.read<string>(`texts/${docId}`) ?? '', f = withDerived(c.sheet)['identity.fullName']
    if (!isArabic(text)) throw new UserError('No Arabic text was found in this document')
    const lines = await translate(this.model, text, f ? String(f.value) : '').catch((e) => { throw new UserError(`The model did not finish the translation. ${friendly(e)}`) })
    this.vault.write(`translations/${docId}`, lines)
    const sure = lines.filter((l) => !l.doubt).map((l) => l.to).join('\n'), { facts } = extract(sure, d.type, { id: d.id, name: d.name })
    return this.change(id, (x) => { let sheet = x.sheet; for (const k of facts) if (!k.key.startsWith('identity.') && !k.key.startsWith('passport.')) sheet = addFact(sheet, k); return { ...x, sheet, docs: x.docs.map((q) => (q.id === docId ? { ...q, translated: { at: new Date().toISOString(), doubts: lines.filter((l) => l.doubt).length } } : q)) } })
  }
  translation(id: string, docId: string) { if (!this.get(id).docs.some((d) => d.id === docId)) throw new UserError('No such document'); const l = this.vault.read<TranslatedLine[]>(`translations/${docId}`); if (!l) throw new UserError('Translate this document first'); return l }
  /** Corrects one line by hand. A line the applicant wrote is no longer in doubt. */
  fixTranslation(id: string, docId: string, n: number, to: string) { const l = this.translation(id, docId); if (!l[n] || !to.trim()) throw new UserError('Nothing to change'); l[n] = { from: l[n].from, to: to.trim().slice(0, 600) }; this.vault.write(`translations/${docId}`, l); return this.change(id, (c) => ({ ...c, docs: c.docs.map((d) => (d.id === docId ? { ...d, translated: { ...d.translated!, doubts: l.filter((x) => x.doubt).length } } : d)) })) }
  async translationPdf(id: string, docId: string) { const l = this.translation(id, docId); return this.browsers.print(translationHtml(this.get(id).docs.find((d) => d.id === docId)!.name, l)) }
  /** A second model looks for reasons to refuse. */
  async opinion(id: string) {
    const c = this.get(id); if (!this.model) throw new UserError('A second opinion needs a model. Choose one in Settings.')
    const pack = this.pack(c), o = await secondOpinion(this.model, c, pack.name, audit(pack, c.sheet, c.docs), (d) => this.vault.read<string>(`texts/${d}`) ?? '').catch((e) => { throw new UserError(`The model did not answer. ${friendly(e)}`) })
    return this.change(id, (x) => ({ ...x, opinion: o }))
  }

  // Runs -------------------------------------------------------------------------------------------------------------
  private needs = (c: Case) => tripNeeds(this.pack(c), c.sheet, c.docs, c.watch?.state === 'booked' ? (c.watch.found?.date ?? null) : null)
  /** `resume` carries on from the page where the last run stopped, keeping the record of what was typed. */
  async run(id: string, opts: { resume?: boolean } = {}) {
    const c = this.get(id), live = this.runners.get(id), last = this.runOf(id), from = opts.resume && last?.at && ['stopped', 'failed'].includes(last.state) && last.url === this.address(c.portalUrl) ? structuredClone(last) : undefined
    if (!c.portalUrl) throw new UserError('Add the address of the portal first')
    void live; return this.launch(id, c.portalUrl, from)
  }
  /** Leaves this browser and starts the application again in the person's own Chrome. */
  async inChrome(id: string) {
    if (!this.chrome.live) throw new UserError('Your Chrome is not connected yet. Set it up in Settings.')
    const end = this.finished.get(id); this.stop(id); await end; return this.run(id)
  }
  /** Opens the hotel's or agent's own site and fills the guest details. The applicant approves the price and terms before anything is booked. */
  async book(id: string, p: { url: string; kind?: string }) {
    const c = this.get(id), n = this.needs(c), url = this.address(String(p.url ?? '').trim()); if (!url) throw new UserError('Paste the address of the page where you want to book')
    if (!n.ready) throw new UserError('Add your arrival and departure dates first')
    const b: Booking = { id: randomUUID().slice(0, 8), kind: p.kind === 'flight' ? 'flight' : 'hotel', url, state: 'open', at: new Date().toISOString() }
    const run = await this.launch(id, url, undefined, b, { checkIn: String(withDerived(c.sheet)['trip.arrival']!.value), holdUntil: n.holdUntil })
    this.change(id, (x) => ({ ...x, bookings: [...(x.bookings ?? []), b] })); return run
  }
  /** Notes that the applicant cancelled a booking. The papers and checks stop counting it. */
  setBooking(id: string, bid: string, state: string) {
    if (state !== 'cancelled') throw new UserError('Unknown booking state')
    const b = this.get(id).bookings?.find((x) => x.id === bid); if (!b) throw new UserError('No such booking')
    const doc = b.reference && this.get(id).docs.find((d) => d.name.includes(b.reference!)); if (doc) this.removeDocument(id, doc.id)
    return this.change(id, (c) => ({ ...c, bookings: c.bookings!.map((x) => (x.id === bid ? { ...x, state: 'cancelled' } : x)) }))
  }
  setPlan(id: string, plan: Record<string, unknown>) { return this.change(id, (c) => ({ ...c, plan: Object.fromEntries(Object.entries({ ...c.plan, ...plan }).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && String(v ?? '').trim()).map(([k, v]) => [k, String(v).trim().slice(0, 400)])) })) }
  async paperPdf(id: string, kind: PaperKind) { const { title, html } = paperHtml(kind, this.get(id)); return { title, pdf: await this.browsers.print(html).catch((e) => { throw new UserError(friendly(e)) }) } }
  /** Says so three days before free cancellation ends. */
  private remind() {
    for (const c of [...this.cases.values()]) for (const b of dueReminders(c.bookings ?? [])) {
      const text = `Free cancellation${b.name ? ` for ${b.name}` : ''} ends on ${longDate(b.terms!.cancelBy!)}. Keep the booking or cancel it before then.`
      this.deps.notify({ title: 'A booking needs a decision', body: 'Free cancellation ends soon on one of your bookings. Open Clementine to see which.', urgent: true })
      this.change(c.id, (x) => ({ ...x, bookings: x.bookings!.map((y) => (y.id === b.id ? { ...y, reminded: true } : y)), notes: [...x.notes, { at: new Date().toISOString(), who: 'clementine' as const, text }].slice(-200) }))
    }
  }

  // Hands-free --------------------------------------------------------------------------------------------------------
  private autos = new Map<string, AbortController>()
  private note(id: string, step: string, on = true) { if (this.cases.has(id)) this.change(id, (c) => ({ ...c, auto: { ...c.auto!, on, step }, notes: [...c.notes, { at: new Date().toISOString(), who: 'clementine' as const, text: step }].slice(-200) })) }
  /** Runs everything in order inside the limits the applicant set: missing details, a stay, the application, the appointment. */
  handsFree(id: string, p: Partial<Auto>) {
    const c = this.get(id); if (!c.portalUrl) throw new UserError('Add the address of the portal first')
    if (this.autos.has(id)) throw new UserError('It is already running')
    const day = (x: unknown) => /^\d{4}-\d\d-\d\d$/.test(String(x)), slots = p.slots?.url ? { url: this.address(String(p.slots.url).trim()), from: String(p.slots.from), to: String(p.slots.to) } : null
    if (slots && (!day(slots.from) || !day(slots.to) || slots.from > slots.to)) throw new UserError('Choose the first and last day that suit you for the appointment')
    const auto: Auto = { on: true, step: 'Starting', stayUrl: p.stayUrl ? this.address(String(p.stayUrl).trim()) : '', maxPrice: Math.max(0, Number(p.maxPrice) || 0), currency: /^[A-Z]{3}$/.test(String(p.currency)) ? String(p.currency) : 'EUR', send: p.send === true, slots }
    const stop = new AbortController(); this.autos.set(id, stop); this.change(id, (x) => ({ ...x, auto }))
    void this.chain(id, auto, stop.signal).catch((e) => { if (!stop.signal.aborted) this.note(id, friendly(e), false) }).finally(() => { this.autos.delete(id); if (this.cases.has(id) && this.get(id).auto?.on) this.change(id, (x) => ({ ...x, auto: { ...x.auto!, on: false } })) })
    return this.view(this.get(id))
  }
  private async chain(id: string, auto: Auto, stop: AbortSignal) {
    for (let i = 0; i < 4; i++) {
      const need = missingFacts(this.pack(this.get(id)), this.get(id).sheet).filter((k) => !k.startsWith('stay.') || !auto.stayUrl); if (!need.length) break
      this.note(id, `Asking for ${need.length} missing ${need.length === 1 ? 'detail' : 'details'} once, before it starts`)
      const a = await this.gates.ask({ caseId: id, type: 'question', title: `${need.length} ${need.length === 1 ? 'detail' : 'details'} before it starts`, detail: 'Answer these once and the rest runs by itself.', fields: need.map((k) => { const d = FACT_BY_KEY.get(k)!; return { id: k, title: d.question, section: d.group, key: k, input: d.values || d.type === 'bool' ? 'choice' as const : d.type === 'date' ? 'date' as const : 'text' as const, options: d.type === 'bool' ? ['Yes', 'No'] : Object.values(d.values ?? {}).map((x) => x[0][0].toUpperCase() + x[0].slice(1)), required: true } }) }, stop)
      if (!a.ok) throw new UserError('Stopped: you closed the questions'); this.setFacts(id, a.answers ?? {})
    }
    if (auto.stayUrl && this.needs(this.get(id)).nights) {
      this.note(id, 'Booking a place to stay'); await this.book(id, { url: auto.stayUrl }); const r = await this.finished.get(id); stop.throwIfAborted()
      if (r?.state !== 'done') throw new UserError(`The stay was not booked. ${r?.error ?? r?.now ?? ''}`.trim())
    }
    // A form with a known problem in it is shown first, whatever the limits say.
    const now = this.get(id), wrong = audit(this.pack(now), now.sheet, now.docs).filter((x) => x.level === 'blocker' && !x.id.startsWith('doc-'))
    if (wrong.length && auto.send) this.change(id, (c) => ({ ...c, auto: { ...c.auto!, send: false } }))
    this.note(id, wrong.length ? `Filling the application. You will see it before it goes, because of this: ${wrong[0].title}` : 'Filling the application'); await this.run(id); const r = await this.finished.get(id); stop.throwIfAborted()
    if (r?.state !== 'done') throw new UserError(`The application was not sent. ${r?.error ?? r?.now ?? ''}`.trim())
    if (auto.slots) { this.watch(id, { url: auto.slots.url, everyMinutes: 15, mode: 'book', window: { from: auto.slots.from, to: auto.slots.to, earliest: '08:00', latest: '17:00', weekdays: [] } }); this.note(id, 'Sent. Now watching for an appointment, and booking the first one that fits', false) }
    else this.note(id, r.reference ? `All done. Reference ${r.reference}` : 'All done', false)
    this.deps.notify({ title: 'Hands-free run finished', body: 'Your application went through. Open Clementine for the details.' })
  }
  private finished = new Map<string, Promise<Run>>()

  private async launch(id: string, url: string, from?: Run, b?: Booking, hold?: { checkIn: string | null; holdUntil: string | null }) {
    const live = this.runners.get(id)
    if (live && ['running', 'waiting', 'yours'].includes(live.runner.run.state)) throw new UserError('This application is already running')
    if (live) { await live.portal.close().catch(() => {}); this.runners.delete(id) }
    const portal: Portal = this.chrome.live && /^(https:|http:\/\/127\.0\.0\.1)/.test(url) ? new ChromePage(this.chrome) : await this.browsers.open(id).catch((e) => { throw new UserError(friendly(e)) })
    // A booking is not the application, so it never takes the application's place in the record.
    const keep = (run: Run) => { if (this.cases.has(id) && !b) this.change(id, (x) => ({ ...x, lastRun: structuredClone(run) })) }
    const runner = new Runner(portal, this.address(url), { case: () => this.get(id), save: (f) => { this.change(id, f) }, readDoc: (d) => this.vault.readBytes(`docs/${d}`), capture: (n) => { const f = this.frames.get(id); if (f) (this.roll.get(id) ?? this.roll.set(id, []).get(id)!)[n] = f; keep(runner.run) } }, this.gates, this.deps, from, hold)
    this.roll.set(id, []); this.runners.set(id, { runner, portal })
    await portal.stream((f) => { this.frames.set(id, f); this.events.emit('frame', id, f) })
    this.finished.set(id, runner.start().then(async (run) => { keep(run); if (b) await this.booked(id, b.id, run, runner, portal).catch((e) => console.error(friendly(e))); return run }))
    return runner.run
  }
  /** Keeps the confirmation page as a document, so the form, the checks and the papers can use it. */
  private async booked(id: string, bid: string, run: Run, runner: Runner, portal: Portal) {
    if (!this.cases.has(id)) return
    const ok = run.state === 'done'; let name: string | undefined
    if (ok) {
      const kind = this.get(id).bookings?.find((x) => x.id === bid)?.kind ?? 'hotel', pdf = await portal.pdf().catch(() => null)
      if (pdf) await this.addDocument(id, `${kind === 'hotel' ? 'Hotel' : 'Flight'} confirmation ${run.reference ?? ''}`.trim() + '.pdf', 'application/pdf', Buffer.from(pdf), kind)
      if (kind === 'hotel') name = String(this.get(id).sheet.facts['stay.name']?.value ?? '') || undefined
    }
    this.change(id, (c) => ({ ...c, bookings: (c.bookings ?? []).map((x) => (x.id === bid ? { ...x, state: ok ? 'booked' : 'stopped', ...(name ? { name } : {}), ...(runner.terms ? { terms: runner.terms } : {}), ...(run.reference ? { reference: run.reference } : {}) } : x)) }))
  }
  runOf = (id: string) => { const r = this.runners.get(id)?.runner.run; return (r && !(r.booking && !['running', 'waiting', 'yours'].includes(r.state)) ? r : this.get(id).lastRun) ?? null }
  exposed = (id: string, n: number) => { const f = this.roll.get(id)?.[n]; if (!f) throw new UserError('That picture is gone. Pictures are only kept while Clementine is open.'); return f }
  frame = (id: string) => this.frames.get(id) ?? null
  stop(id: string) { this.autos.get(id)?.abort(new Error('stopped')); this.runners.get(id)?.runner.stop() }
  takeWheel(id: string) { this.runners.get(id)?.runner.takeWheel() }
  handBack(id: string) { this.runners.get(id)?.runner.handBack() }
  input(id: string, i: LiveInput) { return this.runners.get(id)?.runner.input(i) }
  answer(gateId: string, a: Answer) {
    const g = this.gates.list().find((x) => x.id === gateId)
    if (a.ok && g?.type === 'question') for (const f of g.fields!) {
      const v = a.answers?.[f.id]?.trim() ?? ''
      if (!v && f.required) throw new UserError(`Answer "${f.title}" to continue`)
      if (v && f.key && !f.options.length && !normaliseValue(f.key, v, parseDate)) throw new UserError(`"${v}" is not a valid answer to "${f.title}"`)
    } if (!this.gates.answer(gateId, a)) throw new UserError('That question has already been answered') }

  // Appointments -----------------------------------------------------------------------------------------------------
  watch(id: string, p: Pick<Watch, 'url' | 'everyMinutes' | 'window' | 'mode'>) {
    this.get(id)
    if (!/^\d{4}-\d\d-\d\d$/.test(p.window?.from) || !/^\d{4}-\d\d-\d\d$/.test(p.window?.to) || p.window.from > p.window.to) throw new UserError('Choose the first and last date that suit you')
    this.watchers.get(id)?.halt()
    const w: Watch = { id: randomUUID().slice(0, 8), caseId: id, url: this.address(p.url), everyMinutes: Math.max(MIN_MINUTES, Number(p.everyMinutes) || 15), window: { from: p.window.from, to: p.window.to, earliest: p.window.earliest || '00:00', latest: p.window.latest || '23:59', weekdays: (p.window.weekdays ?? []).filter((d) => d >= 0 && d <= 6) }, mode: p.mode === 'book' ? 'book' : 'tell', state: 'watching', checks: 0, seen: [], message: 'Starting' }
    this.startWatcher(id, w); return this.get(id).watch!
  }
  private startWatcher(id: string, w: Watch) {
    const x = new Watcher(w, () => this.browsers.open(id), (n) => { if (this.cases.has(id)) { this.change(id, (c) => ({ ...c, watch: n })); this.deps.emit({ type: 'watch', caseId: id, watch: n }) } }, this.deps, this.opts.minute)
    this.watchers.set(id, x); x.start()
  }
  resumeWatch(id: string) { const w = this.get(id).watch; if (!w) throw new UserError('Nothing to resume'); this.watchers.get(id)?.halt(); this.startWatcher(id, w); return this.get(id).watch! }
  stopWatch(id: string) { this.watchers.get(id)?.stop() }

  // Conversation -----------------------------------------------------------------------------------------------------
  async say(id: string, text: string) {
    const c = this.get(id), now = () => new Date().toISOString()
    const r = await converse(text, this.pack(c), c, this.gates.list().filter((g) => g.caseId === id), this.model).catch((e) => ({ text: `The model did not answer. ${friendly(e)}`, set: [], command: undefined }))
    this.change(id, (x) => ({ ...x, notes: [...x.notes, { at: now(), who: 'you' as const, text }, { at: now(), who: 'clementine' as const, text: r.text }].slice(-200) }))
    if (r.set.length) this.setFacts(id, Object.fromEntries(r.set.map((s) => [s.key, s.value])))
    if (r.command === 'stop') this.stop(id)
    if (r.command === 'run') await this.run(id).catch((e) => this.change(id, (x) => ({ ...x, notes: [...x.notes, { at: now(), who: 'clementine' as const, text: friendly(e) }] })))
    return r
  }
  async close() { clearInterval(this.clock); for (const a of this.autos.values()) a.abort(new Error('stopped')); for (const p of this.phones) p.halt(); for (const w of this.watchers.values()) w.halt(); for (const r of this.runners.values()) r.runner.stop(); this.local.cancel(); this.local.rest(); await this.browsers.close() }
}
