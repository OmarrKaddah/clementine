import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FACTS, fuzzPortal } from '../bench/fuzz-portal.ts'
import { serve } from '../src/interface/http.ts'
import { makeService, tmp } from './helpers.ts'

const live = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url === '/login' ? '<form><label>Email <input></label><label>Password <input type=password></label></form>' : readFileSync(new URL('./fixtures/live/india.html', import.meta.url))) })
const s = makeService(), dir = tmp(); let ctx: BrowserContext, web: Awaited<ReturnType<typeof serve>>, ext = '', caseId = '', at = ''
beforeAll(async () => {
  cpSync(fileURLToPath(new URL('../extension', import.meta.url)), `${dir}/ext`, { recursive: true }); cpSync(fileURLToPath(new URL('../src/infrastructure/inpage.js', import.meta.url)), `${dir}/ext/inpage.js`)
  await new Promise<void>((r) => live.listen(0, '127.0.0.1', r)); at = `http://127.0.0.1:${(live.address() as AddressInfo).port}`
  web = await serve({ service: s, port: 0, webDir: dir }); caseId = s.create('schengen', 'Amara', 'https://example.org').id; s.setFacts(caseId, FACTS)
  ctx = await chromium.launchPersistentContext(`${dir}/profile`, { ...(process.env.CLEMENTINE_CHROMIUM ? { executablePath: process.env.CLEMENTINE_CHROMIUM } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${dir}/ext`, `--load-extension=${dir}/ext`] })
  const w = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 15_000 })); ext = new URL(w.url()).host
}, 40_000)
afterAll(async () => { await ctx?.close(); await web?.close(); await s.close(); live.closeAllConnections(); live.close() })
const panelFor = async (p: Page) => { await p.bringToFront(); const helper = await ctx.newPage(); await helper.goto(`chrome-extension://${ext}/panel.html`); const id = await helper.evaluate(async (u) => (await (globalThis as any).chrome.tabs.query({})).find((t: any) => t.url === u)?.id, p.url()); await helper.goto(`chrome-extension://${ext}/panel.html?tab=${id}`); await p.bringToFront(); return helper }

describe('Chrome companion', () => {
  it('connects only with the right key', async () => {
    const p = await ctx.newPage(); await p.goto(`chrome-extension://${ext}/panel.html`); await p.fill('#address', web.url); await p.fill('#key', 'wrong'); await p.click('#pair button'); await p.waitForSelector('#error:has-text("does not match")')
    await p.fill('#key', s.companionKey()); await p.click('#pair button'); await p.waitForSelector('#main:not([hidden])'); expect(await p.textContent('#who')).toContain('Amara'); await p.close()
  }, 20_000)
  it('its key opens nothing but its own calls', async () => {
    const h = { 'x-clementine-companion': s.companionKey() }; expect((await fetch(`${web.url}/api/state`, { headers: h })).status).toBe(401); expect((await fetch(`${web.url}/companion/${caseId}/documents`, { headers: h })).status).toBe(404)
    expect((await fetch(`${web.url}/companion/list`, { headers: { ...h, origin: 'https://evil.example' } })).status).toBe(401)
  })
  it('fills the live India layout, asks what it lacks, and leaves the check, the declaration and the button', async () => {
    const own = s.create('schengen', 'Mara', 'https://example.org').id; s.setFacts(own, { ...FACTS, 'identity.nationality': 'Egypt' }); const p = await ctx.newPage(); await p.goto(`${at}/india`); const panel = await panelFor(p); await panel.selectOption('#who', own); await panel.click('#fill'); await panel.waitForSelector('#status:has-text("filled")'); expect(await p.inputValue('[name=pno]')).toBe('B04417725'); expect(await p.isVisible('[role=dialog]')).toBe(true)
    await p.click('[role=dialog] button'); await panel.click('#fill'); await panel.waitForSelector('#ask:not([hidden])'); expect(await panel.locator('#ask label').count()).toBe(1); await panel.selectOption('#ask select', 'DELHI AIRPORT'); await panel.click('#ask button'); await expect.poll(() => p.inputValue('[name=port]'), { timeout: 8000 }).toBe('DELHI AIRPORT')
    expect(await p.inputValue('[name=dob]')).toBe('07/02/1991'); expect(await p.inputValue('[name=arr]')).toBe('12/03/2027'); expect(await p.inputValue('[name=cap]')).toBe(''); expect(await p.isChecked('[name=ok]')).toBe(false); expect(p.url()).toBe(`${at}/india`); expect(await panel.textContent('#yours')).toMatch(/above text/); await p.close(); await panel.close()
  }, 40_000)
  it('stops at a password', async () => { const p = await ctx.newPage(); await p.goto(`${at}/login`); const panel = await panelFor(p); await panel.click('#fill'); await panel.waitForSelector('#error:has-text("Sign in yourself")'); await p.close(); await panel.close() }, 20_000)
  it('fills varied portals page by page with a person pressing the buttons', async () => {
    let done = 0
    for (let seed = +(process.env.SEED ?? 300); done < 6; seed++) {
      const q = await fuzzPortal(seed); if (q.fields.some((f) => !f.decoy && !(f.q.k in FACTS))) { q.close(); continue }
      const p = await ctx.newPage(); await p.goto(q.url); const panel = await panelFor(p); await panel.selectOption('#who', caseId); const area = q.traits.frame ? p.frameLocator('iframe') : p
      for (let i = 0; i < q.traits.pages; i++) {
        await panel.click('#fill'); await panel.waitForSelector('#status:has-text("filled")', { timeout: 8000 }); const d = area.locator('[name=decl]'); if (await d.count()) await d.check(); await area.locator('button[type=submit]').click(); await p.waitForTimeout(500); if (process.env.DBG) console.log(seed, i, Date.now() % 1e6, await panel.textContent('#status'), await panel.textContent('#error'), JSON.stringify(q.fields.filter((f) => f.page <= i && !f.decoy && !q.got(f)).map((f) => f.label)), (await p.textContent('body'))!.slice(0, 80))
      }
      expect([seed, q.submitted()]).toEqual([seed, 1]); for (const f of q.fields) expect([seed, f.label, f.accept.includes(q.got(f)), q.got(f)]).toEqual([seed, f.label, true, q.got(f)]); done++; await p.close(); await panel.close(); q.close()
    }
  }, 90_000)
})
