/** The whole journey in a real Chrome with the companion, against the practice portal. */
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AppEvent } from '../src/application/ports.ts'
import { serve } from '../src/interface/http.ts'
import { startSandbox, type Sandbox } from '../sandbox/portal.ts'
import { maze } from '../sandbox/maze.ts'
import { PERSON } from '../bench/maze.ts'
import { finished, makeService, tmp } from './helpers.ts'

let box: Sandbox, s: ReturnType<typeof makeService>, ctx: BrowserContext, web: Awaited<ReturnType<typeof serve>>; const dir = tmp(), at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
beforeAll(async () => {
  box = await startSandbox({ port: 0 }); s = makeService({ sandboxUrl: box.url }); cpSync(at('../extension'), `${dir}/ext`, { recursive: true }); cpSync(at('../src/infrastructure/inpage.js'), `${dir}/ext/inpage.js`)
  // A test cannot press Chrome's own permission prompt, so here the permission is given in advance.
  const m = JSON.parse(readFileSync(`${dir}/ext/manifest.json`, 'utf8')); m.host_permissions.push('https://*/*'); delete m.optional_host_permissions; writeFileSync(`${dir}/ext/manifest.json`, JSON.stringify(m))
  web = await serve({ service: s, port: 0, webDir: dir })
  ctx = await chromium.launchPersistentContext(`${dir}/profile`, { ...(process.env.CLEMENTINE_CHROMIUM ? { executablePath: process.env.CLEMENTINE_CHROMIUM } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${dir}/ext`, `--load-extension=${dir}/ext`] })
  const w = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 15_000 })); await w.evaluate((link) => (globalThis as any).chrome.storage.local.set({ link, own: true }), { key: s.companionKey(), address: web.url })
  for (let i = 0; i < 100 && !s.chrome.live; i++) await new Promise((r) => setTimeout(r, 100))
}, 40_000)
afterAll(async () => { await ctx?.close(); await s.close(); await web?.close(); await box?.close() })
const run = async (url: string, gate: (g: any, id: string) => void) => { const c = s.create('schengen', 'x', url); s.setFacts(c.id, PERSON); const on = (e: AppEvent) => { if (e.type === 'gate' && e.gate.caseId === c.id) gate(e.gate, c.id) }; s.events.on('event', on); const end = finished(s, c.id); await s.run(c.id); const r = await end; s.events.off('event', on); return r }

describe('in the person\'s own Chrome', () => {
  it('connects by itself', () => expect(s.chrome.live).toBe(true))
  it('fills, asks for a signature and sends, in a tab it opened', async () => {
    const m = maze(['choices', 'detour']), url = await m.open(), signed: string[] = []
    // No model: the start words and the person get it through the two choices.
    const r = await run(`${url}form`, (g, id) => { if (g.type === 'sign') { signed.push(g.sign.button); s.answer(g.id, { ok: true, hash: g.sign.hash }) } else { signed.push(g.title); s.stop(id) } })
    expect([r.own, r.state, signed, m.sent.data.surname?.toUpperCase(), m.sent.data.dob]).toEqual([true, 'done', ['Submit application'], 'LINDEN', '1994-08-12']); expect(ctx.pages().some((p) => p.url().startsWith(url))).toBe(true); m.close()
  }, 60_000)
  it('lets go when the person clicks the page', async () => {
    const m = maze([]), url = await m.open(); let asked = 0
    const r = run(`${url}form`, (g, id) => { asked++; if (g.type === 'sign') { const p = ctx.pages().find((x) => x.url().startsWith(url))!; void p.mouse.click(5, 300).then(() => s.answer(g.id, { ok: false })).then(() => setTimeout(() => s.stop(id), 800)) } else s.stop(id) }); const x = await r
    expect(x.state).toBe('stopped'); expect(m.done()).toBe(false); expect(asked).toBe(1); m.close()
  }, 60_000)
  it('refuses to act in a tab it did not open, or to run anything but page functions', async () => {
    const p = await ctx.newPage(); await p.goto(box.url); await expect(s.chrome.ask({ op: 'goto', url: box.url }, 999_999)).rejects.toThrow(/No tab/)
    const w = ctx.serviceWorkers()[0], other = await w.evaluate(async (u) => (await (globalThis as any).chrome.tabs.query({})).find((t: any) => t.url?.startsWith(u)).id, box.url)
    await expect(s.chrome.ask({ op: 'page', fn: 'survey', args: [] }, other)).rejects.toThrow(/did not open/); await expect(s.chrome.ask({ op: 'page', fn: 'eval', args: ['1'] }, other)).rejects.toThrow()
  }, 30_000)
})
