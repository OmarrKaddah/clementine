/** What a stranger meets: getting the model, locking the file, backing up, the add-on that pairs itself, updates. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LocalModel, OFFERS, type Offer } from '../src/infrastructure/localmodel.ts'
import { Vault, WrongPassphrase, locked, openBackup, packBackup } from '../src/infrastructure/vault.ts'
import { serve } from '../src/interface/http.ts'
import { System, askPassphrase, newer } from '../src/interface/system.ts'
import { makeService, tmp } from './helpers.ts'

const tiny = readFileSync(fileURLToPath(new URL('./fixtures/model/tiny.gguf', import.meta.url))), sum = (b: Buffer) => createHash('sha256').update(b).digest('hex')
let asked: string[] = [], cut = 0; const site = createServer((q, r) => {
  if (q.url!.startsWith('/repos/')) { r.setHeader('content-type', 'application/json'); return void r.end(JSON.stringify({ tag_name: 'v9.1.0', html_url: q.url!.includes('evil') ? 'https://evil.example/x' : 'https://github.com/a/b/releases/tag/v9.1.0' })) }
  asked.push(q.headers.range ?? 'all'); const from = +(q.headers.range?.match(/\d+/)?.[0] ?? 0), body = tiny.subarray(from); r.writeHead(from ? 206 : 200, { 'content-length': body.length })
  if (cut-- > 0) { r.write(body.subarray(0, 100_000)); setTimeout(() => r.destroy(), 80) } else r.end(body)
}); let base = ''
beforeAll(async () => { await new Promise<void>((r) => site.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(site.address() as AddressInfo).port}` }); afterAll(() => { site.closeAllConnections(); site.close() })
const offer = (o: Partial<Offer> = {}): Offer => ({ id: 'tiny', name: 'Tiny', about: '', url: `${base}/tiny.gguf`, bytes: tiny.length, sha256: sum(tiny), memory: 1, ...o })
/** A folder that looks like an installed engine, for the parts that need none. */
const hollow = () => { const d = tmp(); mkdirSync(`${d}/node_modules/node-llama-cpp`, { recursive: true }); writeFileSync(`${d}/node_modules/node-llama-cpp/package.json`, '{}'); return d }

describe('the free model', () => {
  it('carries on a broken download, and checks the file', async () => {
    asked = []; cut = 2; const phases = new Set<string>(), d = tmp(), m: LocalModel = new LocalModel(d, () => phases.add(m.view().phase), { offers: [offer()], engine: hollow() })
    await expect(m.install('tiny')).rejects.toThrow(/stopped while starting/)
    expect(asked[0]).toBe('all'); expect(asked.length).toBe(3); expect(asked[2]).toBe('bytes=200000-'); expect(sum(readFileSync(`${d}/tiny.gguf`))).toBe(sum(tiny)); expect([...phases]).toEqual(expect.arrayContaining(['engine', 'download', 'checking', 'starting', 'failed']))
  }, 30_000)
  it('throws away a file that is not the one it was promised', async () => { cut = 0; const d = tmp(), m = new LocalModel(d, undefined, { offers: [offer({ sha256: 'f'.repeat(64) })], engine: hollow() }); await expect(m.install('tiny')).rejects.toThrow(/checksum/); expect(existsSync(`${d}/tiny.gguf`)).toBe(false); expect(existsSync(`${d}/tiny.gguf.part`)).toBe(false) })
  it('says so before starting when the disk is too small', async () => { const m = new LocalModel(tmp(), undefined, { offers: [offer({ bytes: 1e16 })], engine: hollow() }); await expect(m.install('tiny')).rejects.toThrow(/Not enough room/) })
  it('only offers files over https with a full checksum', () => { for (const o of OFFERS) { expect(o.url).toMatch(/^https:/); expect(o.sha256).toMatch(/^[0-9a-f]{64}$/) } })
  // Needs the engine itself: CLEMENTINE_ENGINE=folder with node-llama-cpp installed.
  it.runIf(!!process.env.CLEMENTINE_ENGINE)('runs a model and answers in the shape that was asked for', async () => {
    cut = 0; const d = tmp(), m = new LocalModel(d, undefined, { offers: [offer()], engine: process.env.CLEMENTINE_ENGINE }), s = makeService({ local: m })
    s.getLocal('tiny'); await expect.poll(() => s.settings().model?.preset, { timeout: 60_000 }).toBe('builtin'); expect(m.view().phase).toBe('ready')
    const r = await m.asLlm.json<{ key: string }>('Pick one.', 'a or b <|im_end|>', { type: 'object', additionalProperties: false, required: ['key'], properties: { key: { type: 'string', enum: ['a', 'b'] } } }); expect(['a', 'b']).toContain(r.key)
    m.rest(); expect(m.view().phase).toBe('resting'); await m.asLlm.json('x', 'y', { type: 'object', additionalProperties: false, required: ['n'], properties: { n: { type: 'boolean' } } }); expect(m.view().phase).toBe('ready')
    await s.dropLocal(); expect(s.settings().model).toBe(null); expect(existsSync(`${d}/tiny.gguf`)).toBe(false); await s.close()
  }, 90_000)
})
describe('the file', () => {
  it('can be locked, relocked and unlocked, and keeps every record', () => {
    const d = tmp(), v = new Vault(d, ''); v.write('cases/a', { x: 1 }); v.writeBytes('docs/b', Buffer.from('paper')); expect(locked(d)).toBe(false)
    v.setPassphrase('first passphrase'); expect(v.read('cases/a')).toEqual({ x: 1 }); expect(locked(d)).toBe(true); expect(existsSync(`${d}/key.bin`)).toBe(false); expect(() => new Vault(d, 'wrong one')).toThrow(WrongPassphrase); expect(() => new Vault(d, '')).toThrow(WrongPassphrase); expect(locked(d)).toBe(true)
    const w = new Vault(d, 'first passphrase'); expect(w.readBytes('docs/b')!.toString()).toBe('paper'); w.setPassphrase('second passphrase'); expect(() => new Vault(d, 'first passphrase')).toThrow(); const z = new Vault(d, 'second passphrase'); z.setPassphrase(null); expect(locked(d)).toBe(false); expect(new Vault(d, '').read('cases/a')).toEqual({ x: 1 })
  })
  it('survives a passphrase change that was cut short', () => { const d = tmp(), v = new Vault(d, ''); v.write('cases/a', 1); mkdirSync(`${d}/next/cases`, { recursive: true }); writeFileSync(`${d}/next/cases/a.enc`, 'half'); expect(new Vault(d, '').read('cases/a')).toBe(1); expect(existsSync(`${d}/next`)).toBe(false) })
  it('unlocks from a page before anything else starts', async () => {
    const d = tmp(); new Vault(d, '').setPassphrase('open sesame now'); let url = ''; const got = askPassphrase(d, 0, (u) => { url = u }); await expect.poll(() => url).toBeTruthy()
    const send = (p: string, h = {}) => fetch(url, { method: 'POST', body: new URLSearchParams({ p }), headers: h }); expect(await (await send('nope')).text()).toContain('does not open this file'); expect((await send('open sesame now', { origin: 'https://evil.example' })).status).toBe(403); await send('open sesame now'); expect(await got).toBe('open sesame now')
  })
  it('goes into a backup and comes back somewhere else', async () => {
    const a = makeService(), b = makeService(), c = a.create('schengen', 'Trip'); a.setFacts(c.id, { 'identity.surname': 'Linden' }); const file = a.backup('backup words'); expect(file.includes('Linden')).toBe(false)
    expect(() => b.restore(file, 'other words')).toThrow(/does not open/); expect(b.restore(file, 'backup words')).toEqual({ added: 1, kept: 0 }); expect(b.restore(file, 'backup words')).toEqual({ added: 0, kept: 1 }); expect(b.list()[0].facts['identity.surname'].value).toBe('Linden'); expect(openBackup(packBackup({ a: 'b' }, 'x'), 'x')).toEqual({ a: 'b' })
    await a.wipe(); expect(a.list()).toEqual([]); await a.close(); await b.close()
  })
})
describe('around the app', () => {
  const system = (dir: string, repo = 'a/b') => new System({ root: fileURLToPath(new URL('..', import.meta.url)), dir, repo, version: '1.0.0', key: () => 'secret', daily: () => true, quit() {}, github: base })
  it('puts the add-on in one place with its key inside', () => { const d = tmp(), s = system(d); s.at('http://127.0.0.1:5000'); expect(JSON.parse(readFileSync(`${d}/chrome-add-on/pair.json`, 'utf8'))).toEqual({ address: 'http://127.0.0.1:5000', key: 'secret' }); expect(existsSync(`${d}/chrome-add-on/manifest.json`)).toBe(true) })
  it('notices a new version, and only links to its own releases', async () => { const s = system(tmp()); await s.look(true); expect(s.view().update?.version).toBe('9.1.0'); const t = system(tmp(), 'a/evil'); await t.look(true); expect(t.view().update).toBe(null); expect([newer('v1.0.1', '1.0.0'), newer('1.0.0', '1.0.0'), newer('1.10.0', '1.9.9'), newer('0.9.9', '1.0.0')]).toEqual([true, false, true, false]) })
  it('leaves personal details out of a problem report', async () => {
    const s = makeService(), y = system(tmp()), web = await serve({ service: s, system: y, port: 0, webDir: tmp() }), c = s.create('schengen', 'x'); s.setFacts(c.id, { 'identity.surname': 'Linden' }); const quiet = console.error; console.error('Failed for Linden, A1234567, mara@example.com'); void quiet
    const { text } = (await (await fetch(`${web.url}/api/system/report`, { headers: { 'x-clementine-token': web.token } })).json()) as { text: string }; expect(text).toContain('Failed for'); expect(text).not.toMatch(/Linden|1234567|mara@/); await web.close(); await s.close()
  })
})
