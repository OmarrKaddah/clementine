/** Drives the Trip screen the way a person does: what is missing, a booking with free cancellation, the papers. Records it when VIDEO is set. */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
const out = process.env.SHOTS ?? '/tmp/trip', port = 4791; mkdirSync(out, { recursive: true })
const app = spawn(process.execPath, ['bin/clementine.js', '--demo', '--port', String(port), '--data', mkdtempSync('/tmp/clementine-trip-')], { stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => app.kill())
await new Promise<void>((r) => app.stdout.on('data', (d) => String(d).includes('running at') && r()))
const b = await chromium.launch({ executablePath: process.env.CLEMENTINE_CHROMIUM }), ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(), shots: { t: number; f: string }[] = []
const caps: { t: number; text: string }[] = [], say = (text: string) => caps.push({ t: Date.now() / 1000, text })
const slow = +(process.env.SLOW ?? 0), beat = (n = 1) => p.waitForTimeout(slow * n), shot = (n: string) => p.screenshot({ path: `${out}/${n}.png` }), bad: string[] = []; p.on('console', (m) => m.type() === 'error' && bad.push(m.text())); p.on('pageerror', (e) => bad.push(String(e)))
await p.goto(`http://127.0.0.1:${port}`); await p.waitForSelector('text=Where are you going?')
await p.evaluate(async () => {
  const h = { 'content-type': 'application/json' }, c = await (await fetch('/api/cases', { method: 'POST', headers: h, body: JSON.stringify({ packId: 'schengen', title: 'Bonn in February' }) })).json()
  await fetch(`/api/cases/${c.id}/facts`, { method: 'PUT', headers: h, body: JSON.stringify({ 'identity.surname': 'Linden', 'identity.givenNames': 'Mara Elise', 'contact.email': 'mara.linden@example.com', 'contact.phone': '+20 100 000 0000', 'contact.street': 'Harbour Street', 'contact.houseNumber': '14', 'contact.city': 'Port Elin', 'contact.postalCode': '4417', 'contact.country': 'Egypt', 'work.occupation': 'Teacher', 'work.employer': 'Elin Harbour School', 'trip.arrival': '2027-02-23', 'trip.departure': '2027-03-04', 'trip.destination': 'Germany', 'trip.city': 'Bonn', 'trip.purpose': 'tourism', 'trip.entries': 'single', 'funding.payer': 'self' }) }); location.hash = c.id
}); await p.waitForSelector('h1:has-text("Bonn in February")')
if (process.env.VIDEO) { mkdirSync(process.env.VIDEO, { recursive: true }); const cdp = await ctx.newCDPSession(p); cdp.on('Page.screencastFrame', (e) => { const f = `${process.env.VIDEO}/${String(shots.length).padStart(5, '0')}.jpg`; writeFileSync(f, Buffer.from(e.data, 'base64')); shots.push({ t: e.metadata.timestamp!, f }); void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}) }); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1440, maxHeight: 900 }) }
say('It works out what the visa file still needs, for your exact dates.'); await p.click('nav.tabs >> text=Trip'); await beat(4); await shot('1-trip')
await p.locator('.trip form input').pressSequentially('sandbox:/stay?from=2027-02-23&to=2027-03-04&city=Bonn', { delay: slow / 25 }); await beat(); await p.click('text=Fill it in'); say('Practice hotel: it skips the non-refundable rate and picks the cheapest one you can cancel.')
await p.waitForSelector('.gate.sign', { timeout: 15000 }); say('Without hands-free, you see the price and the last free day, then approve.'); await p.evaluate(() => scrollTo({ top: 0 })); await beat(5); await shot('5-approve')
await p.click('.gate.sign .primary'); await p.waitForSelector('h2:text-is("Booked")', { timeout: 20000 }); say('Booked. The confirmation goes into the visa file.'); await p.evaluate(() => scrollTo({ top: 0 })); await beat(4); await shot('7-trip')
say('Add your plans, and it writes the itinerary, cover letter and document index.'); await p.locator('.plan input').nth(2).fill('Beethoven House and the old town'); await p.locator('.plan input').nth(4).fill('Day trip to Cologne Cathedral'); await p.locator('.plan input').nth(5).focus(); await beat(3); await shot('8-plan')
await p.click('nav.tabs >> text=Documents'); await beat(3); await shot('9-documents')
const { cookies } = await ctx.storageState(), id = await p.evaluate(() => location.hash.slice(1)); for (const k of ['letter', 'itinerary', 'index']) writeFileSync(`${out}/${k}.pdf`, Buffer.from(await (await fetch(`http://127.0.0.1:${port}/api/cases/${id}/papers/${k}`, { headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') } })).arrayBuffer()))
if (shots.length) writeFileSync(`${process.env.VIDEO}/caps.json`, JSON.stringify({ caps, shots }))
if (shots.length) writeFileSync(`${process.env.VIDEO}/list.txt`, shots.map((x, i) => `file '${x.f}'\nduration ${Math.max(0.01, (shots[i + 1]?.t ?? x.t + 1.5) - x.t).toFixed(3)}`).join('\n'))
console.log('console errors:', bad); app.kill('SIGINT'); await b.close(); process.exit(0)
