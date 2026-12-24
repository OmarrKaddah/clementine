import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { Service, UserError } from '../application/service.ts'
import type { AppEvent } from '../application/ports.ts'
import { FACTS } from '../domain/facts.ts'
import { DOC_LABEL, type DocType } from '../domain/documents.ts'
import type { LiveInput } from '../infrastructure/browser.ts'
import { PRESETS } from '../infrastructure/llm.ts'
import type { System } from './system.ts'

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }
type Ctx = { p: string[]; body: Buffer; json: any; url: URL; res: ServerResponse; req: IncomingMessage }
type Route = [method: string, path: RegExp, run: (c: Ctx) => unknown]

export interface ServerOptions { service: Service; port: number; webDir: string; token?: string; demo?: () => Promise<unknown>; system?: System }
/**
 * Listens on this machine only. Every call needs the session cookie (set with the page) or the token (for MCP),
 * and the Host and Origin must be local, so other websites open in the same browser cannot reach your file.
 */
export async function serve({ service: s, port, webDir, token = randomBytes(24).toString('hex'), demo, system }: ServerOptions) {
  const same = (a: string) => { const x = Buffer.from(a), y = Buffer.from(token); return x.length === y.length && timingSafeEqual(x, y) }
  const local = (h?: string) => !!h && /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(h)
  const originOk = (o?: string) => !o || (() => { try { return local(new URL(o).host) } catch { return false } })()
  const authed = (r: IncomingMessage) => local(r.headers.host) && originOk(r.headers.origin) && (same(r.headers.cookie?.match(/clementine=(\w+)/)?.[1] ?? '') || same(String(r.headers['x-clementine-token'] ?? '')))
  const view = (id: string) => s.view(s.get(id))
  const routes: Route[] = [
    ['GET', /^\/state$/, () => ({ cases: s.list(), packs: s.packs, facts: FACTS.map(({ key, label, type, group, question, values }) => ({ key, label, type, group, question, options: values ? Object.entries(values).map(([value, names]) => ({ value, label: names[0][0].toUpperCase() + names[0].slice(1) })) : undefined })), docTypes: DOC_LABEL, presets: PRESETS, settings: s.settings(), gates: s.gates.list(), local: s.local.view(), system: { ...system?.view(), passphrase: s.hasPassphrase, chrome: s.chrome.live }, runs: Object.fromEntries(s.list().map((c) => [c.id, s.runOf(c.id)])), demo: !!demo })],
    ['PUT', /^\/settings$/, ({ json }) => s.setSettings(json)],
    ['POST', /^\/settings\/test$/, () => s.testModel()],
    ['POST', /^\/local$/, ({ json }) => s.getLocal(String(json.id))],
    ['POST', /^\/local\/cancel$/, () => { s.local.cancel(); return s.local.view() }],
    ['DELETE', /^\/local$/, () => s.dropLocal()],
    ['POST', /^\/backup$/, ({ json, res }) => { const b = s.backup(String(json.passphrase ?? '')); res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }); res.end(b) }],
    ['POST', /^\/restore$/, ({ body, req }) => s.restore(body, decodeURIComponent(String(req.headers['x-passphrase'] ?? '')))],
    ['POST', /^\/passphrase$/, ({ json }) => s.passphrase(String(json.old ?? ''), String(json.next ?? ''))],
    ['POST', /^\/sign-out$/, () => s.signOut()],
    ['DELETE', /^\/everything$/, async () => { await s.wipe(); system?.pair(); return {} }],
    ['POST', /^\/system\/(folder|shortcut|update|quit)$/, ({ p }) => { if (!system) throw new UserError('Not available here'); return p[0] === 'folder' ? system.openAddOn() : p[0] === 'shortcut' ? system.shortcut() : p[0] === 'update' ? system.look(true) : system.quit() }],
    ['GET', /^\/system\/report$/, () => ({ text: s.scrub(system?.report(s) ?? '') })],
    ['POST', /^\/demo$/, () => { if (!demo) throw new UserError('Start Clementine with --demo to use the practice traveller'); return demo() }],
    ['POST', /^\/cases$/, ({ json }) => s.create(json.packId, json.title, json.portalUrl)],
    ['GET', /^\/cases\/(\w+)$/, ({ p }) => view(p[0])],
    ['PATCH', /^\/cases\/(\w+)$/, ({ p, json }) => s.update(p[0], json)],
    ['DELETE', /^\/cases\/(\w+)$/, ({ p }) => { s.remove(p[0]); return {} }],
    ['PUT', /^\/cases\/(\w+)\/facts$/, ({ p, json }) => s.setFacts(p[0], json)],
    ['POST', /^\/cases\/(\w+)\/documents$/, ({ p, body, url, req }) => { const t = url.searchParams.get('type') as DocType | null; if (t && !(t in DOC_LABEL)) throw new UserError('Unknown document type'); return s.addDocument(p[0], (url.searchParams.get('name') || 'document').slice(0, 120), String(req.headers['content-type'] ?? ''), body, t ?? undefined) }],
    ['GET', /^\/cases\/(\w+)\/documents\/(\w+)$/, ({ p, res }) => { const { doc, data } = s.document(p[0], p[1]); res.writeHead(200, { 'content-type': /^(image\/(png|jpeg|webp)|application\/pdf)$/.test(doc.mime) ? doc.mime : 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox' }); res.end(data) }],
    ['DELETE', /^\/cases\/(\w+)\/documents\/(\w+)$/, ({ p }) => s.removeDocument(p[0], p[1])],
    ['POST', /^\/cases\/(\w+)\/opinion$/, ({ p }) => s.opinion(p[0])],
    ['POST', /^\/cases\/(\w+)\/documents\/(\w+)\/translation$/, ({ p }) => s.translateDocument(p[0], p[1])],
    ['PUT', /^\/cases\/(\w+)\/documents\/(\w+)\/translation$/, ({ p, json }) => s.fixTranslation(p[0], p[1], Number(json.line), String(json.text ?? ''))],
    ['GET', /^\/cases\/(\w+)\/documents\/(\w+)\/translation$/, ({ p }) => s.translation(p[0], p[1])],
    ['GET', /^\/cases\/(\w+)\/documents\/(\w+)\/translation\.pdf$/, async ({ p, res }) => { const b = await s.translationPdf(p[0], p[1]); res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="translation.pdf"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(b) }],
    ['POST', /^\/cases\/(\w+)\/run$/, ({ p, json }) => s.run(p[0], { resume: json.resume === true })],
    ['POST', /^\/cases\/(\w+)\/chrome$/, ({ p }) => s.inChrome(p[0])],
    ['POST', /^\/cases\/(\w+)\/companion$/, ({ p, json }) => s.companion(p[0], String(json.title ?? '').slice(0, 80))],
    ['POST', /^\/cases\/(\w+)\/paper$/, ({ p, body }) => s.fillPaper(p[0], body)],
    ['GET', /^\/cases\/(\w+)\/paper$/, ({ p, res }) => { const b = s.paperOf(p[0]); res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="application-form.pdf"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(b) }],
    ['POST', /^\/cases\/(\w+)\/auto$/, ({ p, json }) => s.handsFree(p[0], json)],
    ['POST', /^\/cases\/(\w+)\/bookings$/, ({ p, json }) => s.book(p[0], json)],
    ['PATCH', /^\/cases\/(\w+)\/bookings\/(\w+)$/, ({ p, json }) => s.setBooking(p[0], p[1], String(json.state))],
    ['PUT', /^\/cases\/(\w+)\/plan$/, ({ p, json }) => s.setPlan(p[0], json)],
    ['GET', /^\/cases\/(\w+)\/papers\/(letter|itinerary|index)$/, async ({ p, res }) => { const r = await s.paperPdf(p[0], p[1] as 'letter'); res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${r.title.toLowerCase().replace(/ /g, '-')}.pdf"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(r.pdf) }],
    ['GET', /^\/cases\/(\w+)\/run$/, ({ p }) => s.runOf(p[0]) ?? {}],
    ['GET', /^\/cases\/(\w+)\/frames\/(\d+)$/, ({ p, res }) => { const f = s.exposed(p[0], +p[1]); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }); res.end(f) }],
    ['POST', /^\/cases\/(\w+)\/(stop|take|give)$/, ({ p }) => { if (p[1] === 'stop') s.stop(p[0]); else if (p[1] === 'take') s.takeWheel(p[0]); else s.handBack(p[0]); return {} }],
    ['POST', /^\/cases\/(\w+)\/say$/, ({ p, json }) => s.say(p[0], String(json.text ?? '').slice(0, 4000))],
    ['POST', /^\/cases\/(\w+)\/watch$/, ({ p, json }) => s.watch(p[0], json)],
    ['POST', /^\/cases\/(\w+)\/watch\/(resume|stop)$/, ({ p }) => { if (p[1] === 'stop') { s.stopWatch(p[0]); return {} } return s.resumeWatch(p[0]) }],
    ['GET', /^\/companion$/, () => ({ key: s.companionKey(), live: s.chrome.live })],
    ['GET', /^\/gates$/, () => s.gates.list()],
    ['POST', /^\/gates\/([\w-]+)$/, ({ p, json, req }) => {
      // An assistant connected over MCP can pass on answers. It cannot sign for the applicant or approve an address.
      const g = s.gates.list().find((x) => x.id === p[0])
      if (req.headers['x-clementine-token'] && g && g.type !== 'question') throw new UserError('Only the applicant can do this, in the Clementine window')
      s.answer(p[0], { ok: json.ok !== false, answers: json.answers, hash: json.hash }); return {}
    }],
  ]
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local'), send = (status: number, v: unknown) => { if (!res.headersSent) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) } }
    if (!local(req.headers.host)) { res.writeHead(403); return void res.end() }
    // The Chrome companion has its own key and its own four calls. It cannot reach documents, settings, runs or signatures.
    if (url.pathname.startsWith('/companion/')) {
      const key = String(req.headers['x-clementine-companion'] ?? ''), want = s.companionKey(), a = Buffer.from(key), b = Buffer.from(want)
      if (a.length !== b.length || !timingSafeEqual(a, b) || (req.headers.origin && !/^(chrome|moz)-extension:\/\//.test(req.headers.origin))) return send(401, { error: 'The connection key does not match. Copy it again from Settings in Clementine.' })
      try {
        const chunks: Buffer[] = []; let size = 0; for await (const c of req) { if ((size += c.length) > 12 << 20) throw new UserError('This page is too large'); chunks.push(c) }
        const j = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}, m = url.pathname.match(/^\/companion\/(\w+)\/(plan|pick|answers)$/)
        if (url.pathname === '/companion/work' && req.method === 'POST') return send(200, await s.chrome.poll(Array.isArray(j.replies) ? j.replies : []))
        if (url.pathname === '/companion/list') return send(200, s.list().map((c) => ({ id: c.id, title: c.title, name: [c.facts['identity.givenNames']?.shown, c.facts['identity.surname']?.shown].filter(Boolean).join(' ') })))
        if (m && req.method === 'POST') return send(200, m[2] === 'plan' ? await s.planPage(m[1], j) : m[2] === 'pick' ? s.pickFor(m[1], j) : s.answerPage(m[1], j.items ?? []))
        return send(404, { error: 'Not found' })
      } catch (e) { return send(e instanceof UserError ? 422 : 500, { error: e instanceof UserError ? e.message : 'Something went wrong inside Clementine' }) }
    }
    if (url.pathname.startsWith('/api/')) {
      if (!authed(req)) return send(401, { error: 'Open Clementine from the address it printed when it started' })
      const path = url.pathname.slice(4), hit = routes.map(([m, r, run]) => ({ m, x: path.match(r), run })).find((r) => r.x && r.m === req.method)
      if (!hit) return send(404, { error: 'Not found' })
      try {
        const chunks: Buffer[] = []; let size = 0
        for await (const c of req) { size += c.length; if (size > (path === '/restore' ? 300 << 20 : 21 << 20)) throw new UserError('Files can be up to 20 MB'); chunks.push(c) }
        const body = Buffer.concat(chunks)
        let json = {}; if (/json/.test(req.headers['content-type'] ?? '') && body.length) try { json = JSON.parse(body.toString()) } catch { throw new UserError('That request was not valid JSON') }
        send(200, (await hit.run({ p: hit.x!.slice(1), body, json, url, res, req })) ?? {})
      } catch (e) { if (e instanceof UserError || /reviewed it/.test(String(e))) send(422, { error: (e as Error).message }); else { console.error(e); send(500, { error: 'Something went wrong inside Clementine. Settings, About has a problem report you can copy.' }) } }
      return
    }
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\.])+/, ''), file = join(webDir, rel), found = rel && existsSync(file) && statSync(file).isFile() ? file : join(webDir, 'index.html')
    if (!existsSync(found)) { res.writeHead(503, { 'content-type': 'text/plain' }); return void res.end('The interface is not built. Run: npm run build:web') }
    res.writeHead(200, { 'content-type': MIME[extname(found)] ?? 'application/octet-stream', ...(found.endsWith('index.html') ? { 'set-cookie': `clementine=${token}; Path=/; HttpOnly; SameSite=Strict`, 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } : { 'cache-control': 'max-age=31536000' }) })
    createReadStream(found).pipe(res)
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 16 }), clients = new Set<{ ws: WebSocket; watching: string | null }>()
  server.on('upgrade', (req, sock, head) => { if (!authed(req) || req.url !== '/live') return void sock.destroy(); wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req)) })
  wss.on('connection', (ws) => {
    const c = { ws, watching: null as string | null }; clients.add(c); ws.on('close', () => clients.delete(c)); ws.on('error', () => {})
    let queue = Promise.resolve()
    ws.on('message', (m) => {
      let j: { watch?: string; id?: string; input?: LiveInput }; try { j = JSON.parse(String(m)) } catch { return }
      if (typeof j.watch === 'string') { c.watching = j.watch; const f = s.frame(j.watch); if (f) ws.send(f) }
      if (j.input && j.id) { const { id, input } = j; queue = queue.then(() => s.input(id, input)).catch(() => {}) as Promise<void> }
    })
  })
  s.events.on('event', (e: AppEvent) => { const m = JSON.stringify(e.type === 'settings' ? { type: 'settings', settings: s.settings() } : e.type === 'local' ? { type: 'local', local: s.local.view() } : e); for (const c of clients) c.ws.send(m) })
  // A slow viewer gets fewer frames, not a growing queue.
  s.events.on('frame', (id: string, f: Buffer) => { for (const c of clients) if (c.watching === id && c.ws.bufferedAmount < 1 << 20) c.ws.send(f) })
  await new Promise<void>((r, j) => { server.once('error', j); server.listen(port, '127.0.0.1', r) })
  const at = server.address(); const actual = typeof at === 'object' && at ? at.port : port
  return { url: `http://127.0.0.1:${actual}`, token, close: () => new Promise<void>((r) => { wss.close(); server.closeAllConnections(); server.close(() => r()) }) }
}
