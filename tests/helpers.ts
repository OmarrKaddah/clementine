import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Service } from '../src/application/service.ts'
import { BrowserHost } from '../src/infrastructure/browser.ts'
import { Vault } from '../src/infrastructure/vault.ts'
import type { Gate } from '../src/domain/case.ts'
import type { AppEvent } from '../src/application/ports.ts'

export const tmp = () => mkdtempSync(join(tmpdir(), 'clementine-'))
export function makeService(opts: { sandboxUrl?: string; minute?: number; telegramApi?: string; show?: boolean; local?: import("../src/infrastructure/localmodel.ts").LocalModel } = {}, dir = tmp()) {
  return new Service(new Vault(join(dir, 'vault'), ''), new BrowserHost(join(dir, 'browser'), !opts.show), fileURLToPath(new URL('../packs', import.meta.url)), opts)
}
/** Plays the applicant: answers questions, signs in, solves the practice person check, signs. */
export function applicant(s: Service, answers: Record<string, string>, opts: { onGate?: (g: Gate) => boolean | void; portal: () => import('playwright').Page | undefined }) {
  const gates: Gate[] = []
  s.events.on('event', async (e: AppEvent) => {
    if (e.type !== 'gate') return
    const g = e.gate; gates.push(g)
    if (opts.onGate?.(g)) return
    const page = opts.portal()
    if (g.type === 'question') return void s.answer(g.id, { ok: true, answers: Object.fromEntries(g.fields!.map((f) => [f.id, answers[f.error ? `!${f.title}` : f.key ?? f.title] ?? answers[f.title] ?? ''])) })
    if (g.type === 'sign') return void s.answer(g.id, { ok: true, hash: g.sign!.hash })
    if (g.type === 'signin' && page) { await page.fill('[name=email]', 'a@b.co'); await page.fill('[name=password]', 'practice'); await page.click('button:has-text("Sign in")'); return }
    if (g.type === 'captcha' && page) { const code = await page.locator('svg text').textContent(); await page.fill('[name=captcha]', code!); return }
  })
  return gates
}
export const finished = (s: Service, id: string) => new Promise<import('../src/domain/case.ts').Run>((r) => { const h = (e: AppEvent) => { if (e.type === 'run' && e.run.caseId === id && e.run.endedAt) { s.events.off('event', h); r(e.run) } }; s.events.on('event', h) })
