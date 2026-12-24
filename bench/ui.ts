/** Drives the real interface the way a person does, start to signature. Used for the demo recording and as a smoke test. */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
const out = process.env.SHOTS ?? '/tmp/shots', port = 4790, data = mkdtempSync('/tmp/clementine-ui-')
const app = spawn(process.execPath, ['bin/clementine.js', '--demo', '--port', String(port), '--data', data], { env: { ...process.env, PRACTICE_CODE: 'KP4RX' }, stdio: ['ignore', 'pipe', 'inherit'] })
process.on('exit', () => app.kill())
await new Promise<void>((r) => app.stdout.on('data', (d) => String(d).includes('running at') && r()))
const b = await chromium.launch({ executablePath: process.env.CLEMENTINE_CHROMIUM }), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }}), p = await ctx.newPage()
const shots: { t: number; f: string }[] = []
if (process.env.VIDEO) {
  // Frames straight from the browser with their own clock. Joined by ffmpeg afterwards.
  mkdirSync(process.env.VIDEO, { recursive: true }); const cdp = await ctx.newCDPSession(p)
  cdp.on('Page.screencastFrame', (e) => { const f = `${process.env.VIDEO}/${String(shots.length).padStart(5, '0')}.jpg`; writeFileSync(f, Buffer.from(e.data, 'base64')); shots.push({ t: e.metadata.timestamp!, f }); void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }) })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1440, maxHeight: 900 })
}
const bad: string[] = []; p.on('console', (m) => m.type() === 'error' && bad.push(m.text())); p.on('pageerror', (e) => bad.push(String(e)))
const slow = +(process.env.SLOW ?? 0), beat = (n = 1) => p.waitForTimeout(slow * n), shot = (n: string) => p.screenshot({ path: `${out}/${n}.png` })
/** Clicks on the streamed page, in the portal's own coordinates. */
const tap = async (x: number, y: number) => { const c = p.locator('canvas'); await c.scrollIntoViewIfNeeded(); const r = (await c.boundingBox())!; await p.mouse.click(r.x + (x / 1280) * r.width, r.y + (y / 860) * r.height) }
await p.goto(`http://127.0.0.1:${port}`); await p.waitForSelector('text=Where are you going?'); await p.waitForTimeout(900); await beat(); await shot('01-new')
await p.click('text=Use the practice traveller'); await p.waitForSelector('text=employment-letter.pdf', { timeout: 30000 }); await p.waitForTimeout(300); await beat(2); await shot('02-documents')
await p.click('nav.tabs >> text=Details'); await beat(2); await shot('03-details'); await p.click('nav.tabs >> text=Checks'); await beat(2); await shot('04-checks')
await p.click('text=Fill the application'); await p.waitForSelector('.gate.signin', { timeout: 15000 }); await p.waitForTimeout(500); await shot('05-signin')
await tap(680, 223); await p.keyboard.type('mara@example.com', { delay: slow / 12 }); await p.keyboard.press('Tab'); await p.keyboard.type('practice', { delay: slow / 12 }); await p.keyboard.press('Enter')
await p.waitForSelector('.gate.question', { timeout: 15000 }); await beat(); await p.waitForTimeout(700); await shot('06-question'); await p.locator('.gate.question input').fill('44170'); await beat(); await p.click('.gate.question >> text=Continue')
await p.waitForSelector('text=Have you visited Norvania', { timeout: 15000 }); await beat(); await p.click('.gate.question >> label:has-text("No")'); await beat(); await p.click('.gate.question >> text=Continue')
await p.waitForSelector('.gate.captcha', { timeout: 15000 }); await p.waitForTimeout(400); await shot('07-captcha')
await tap(680, 410); await p.keyboard.type('KP4RX', { delay: 60 + slow / 10 })
await p.waitForSelector('.gate.sign', { timeout: 15000 }); await beat(2); await shot('08-sign'); await p.mouse.move(700, 450); await p.mouse.wheel(0, 500); await beat(2)
await p.click('.gate.sign .primary'); await p.waitForSelector('text=/Reference NV/', { timeout: 15000 }); await p.evaluate(() => scrollTo({ top: 0 })); await p.waitForTimeout(500); await beat(2); await shot('09-sent')
await p.click('nav.tabs >> text=Appointment'); await beat(); await p.click('text=Book the earliest one that fits'); await beat(2); await p.click('text=Start watching'); await p.waitForSelector('.watch', { timeout: 10000 }); await p.waitForTimeout(1800); await p.evaluate(() => scrollTo({ top: 0 })); await beat(2); await shot('10-appointment')
await p.locator('.say input').fill('what is missing'); await p.keyboard.press('Enter'); await p.waitForSelector('.say .last, .notes p'); await beat(2); await shot('11-say')
if (!process.env.VIDEO) {
  // Stop halfway, carry on, fill a PDF, add a travelling companion.
  await p.click('nav.tabs >> text=Portal'); await p.click('text=Fill it again'); await p.waitForSelector('.gate', { timeout: 15000 }); await p.waitForTimeout(500); await p.click('text=Stop'); await p.waitForSelector('text=Carry on where it stopped', { timeout: 8000 }).catch(() => bad.push('no way to carry on')); await shot('15-stopped')
  if (process.env.FORM) { await p.setInputFiles('.paperform input[type=file]', process.env.FORM); await p.waitForSelector('text=Save the filled form'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Save the filled form')]); await dl.saveAs(`${out}/filled.pdf`); await p.locator('.paperform').scrollIntoViewIfNeeded(); await shot('16-paper') }
  await p.click('nav.tabs >> text=Details'); await p.fill('.companion input', 'Jonas, Norvania'); await p.locator('.companion').scrollIntoViewIfNeeded(); await shot('17-companion'); await p.click('text=Add them'); await p.waitForSelector('h1:has-text("Jonas")'); await shot('18-companion-new')
  await p.click('text=Settings'); await p.waitForSelector('text=Provider'); await p.selectOption('.settings select', 'ollama'); await p.click('text=Add a channel'); await p.locator('.channel select').selectOption('telegram'); await shot('12-settings')
  await p.goBack(); await p.setViewportSize({ width: 390, height: 844 }); await p.click('nav.tabs >> text=Details'); await p.waitForTimeout(200); await shot('13-phone'); await p.setViewportSize({ width: 1440, height: 900 }); await p.emulateMedia({ colorScheme: 'dark' }); await shot('14-dark')
  // Every stage by day, by night and on a phone.
  await p.reload(); await p.waitForSelector('.tag')
  for (const [i, name] of ['mara', 'jonas'].entries()) for (const [w, h] of [[1440, 900], [390, 844]] as const) for (const colorScheme of ['light', 'dark'] as const) {
    await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme }); await p.locator(`.tag:has-text("${name === 'mara' ? 'Mara' : 'Jonas'}")`).click(); await p.click('nav.tabs >> text=Documents'); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(900); await shot(`2${i}-${name}-${w}-${colorScheme}`)
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) bad.push(`${name} at ${w}: ${wide}px too wide`)
  }
}
if (shots.length) writeFileSync(`${process.env.VIDEO}/list.txt`, shots.map((x, i) => `file '${x.f}'\nduration ${Math.max(0.01, (shots[i + 1]?.t ?? x.t + 1.5) - x.t).toFixed(3)}`).join('\n'))
await b.contexts()[0].close().catch(() => {}); console.log('console errors:', bad); app.kill('SIGINT'); await b.close(); process.exit(0)
