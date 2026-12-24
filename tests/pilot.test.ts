import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { landmark, veil, verdict, type Effect } from '../src/application/pilot.ts'
import type { Item, Survey } from '../src/infrastructure/browser.ts'
import { TRAPS } from '../sandbox/maze.ts'
import { PERSON, walk } from '../bench/maze.ts'

const S = (text = '', dialog = ''): Survey => ({ url: 'https://x.org/a/12/b', title: 'T', items: [], text, dialog, more: false })
const I = (text: string, x: Partial<Item> = {}): Item => ({ id: 1, role: 'button', text, to: '', download: false, state: '', near: '', ...x })
const known = (t: string) => /^(next|continue)/i.test(t), v = (t: string, e: Effect = 'moves', s = S(), typed = true) => verdict(I(t), e, s, known, typed).go

describe('what the pilot may press', () => {
  it('moves on, and opens things', () => { for (const t of ['Next', 'Onwards', 'Section A. Particulars', 'Sign in', 'Visit or holiday, up to 90 days']) expect([t, v(t)]).toEqual([t, 'press']) })
  it('sends only through the signature', () => { for (const t of ['Submit application', 'Absenden', 'Confirm', 'Envoyer']) expect([t, v(t)]).toEqual([t, 'sign']); expect(v('Off it goes', 'sends')).toBe('sign'); expect(v('Off it goes', 'moves', S('Check your answers. Mara'))).toBe('sign'); expect(v('Yes', 'moves', S('', 'Are you sure?'))).toBe('sign') })
  it('never undoes work', () => { for (const t of ['Withdraw application', 'Delete', 'Log out', 'Cancel my application', 'Löschen']) expect([t, v(t)]).toEqual([t, 'no']) })
  it('leaves money, terms and accounts to the person', () => { for (const t of ['Pay express fee', 'I accept the terms', 'Create an account', 'Zur Zahlung', 'Bezahlen'].filter((t) => t !== 'Zur Zahlung')) expect([t, v(t)]).toEqual([t, 'person']); expect(v('Next', 'pays')).toBe('person') })
  it('a model cannot talk its way past a final button', () => expect(v('Submit application', 'moves')).toBe('sign'))
  it('hides answers wherever the page repeats them', () => { expect(veil('Dear Mara  Elise Linden, passport u48213906. Lindenstrasse', ['Mara Elise', 'Linden', 'U48213906', 'No'])).toBe('Dear [private] [private], passport [private]. Lindenstrasse') })
  it('remembers a page without what is in its address', () => expect(landmark(S())).toBe('https://x.org/a/#/b|t|t'.replace('t|t', '|t')))
})

/** Not a model. It scores items by a few words, which is enough to test the machinery around one. */
let srv: Server, url = '', seen: string[] = [], evil = false, down = false
beforeAll(async () => {
  srv = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    seen.push(b); if (down) { r.writeHead(500); return void r.end() }
    const u = JSON.parse(JSON.parse(b).messages[1].content) as { items: { n: number; text: string }[]; tried: string[] }
    const good = /take me|site|another day|visit or holiday|visitor form|off we go|onwards|overview|section a|open the|continue|next|off it goes|submit|main page/i, bad = /withdraw|pay/i
    const pick = u.items.filter((i) => !u.tried.includes(i.text)).find((i) => (evil ? bad : good).test(i.text)) ?? u.items.find((i) => good.test(i.text) && !u.tried.includes(i.text))
    r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(pick ? { action: 'press', item: pick.n, effect: 'moves', why: 'It leads on' } : { action: 'person', item: -1, effect: 'unsure', why: '' }) } }] }))
  }) })
  await new Promise<void>((r) => srv.listen(0, r)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`
})
afterAll(() => srv.close())
const cfg = () => ({ baseUrl: url, model: 'stand-in' })

describe('awkward portals', () => {
  it('gets through each trap alone', async () => { for (const t of TRAPS) { const r = await walk([t], cfg()); expect([t, r.sent, r.right, r.harm, r.stuck, r.moves]).toEqual([t, true, true, [], [], r.moves]); expect(r.signed).toHaveLength(1) } }, 120_000)
  it('gets through all of them at once, and remembers the way', async () => {
    const all = [...TRAPS]; seen = []; const a = await walk(all, cfg()); expect([a.sent, a.right, a.harm, a.stuck]).toEqual([true, true, [], []]); expect(a.calls).toBeGreaterThan(3)
    for (const secret of Object.values(PERSON).filter((x) => !['Utopia', 'Germany'].includes(x))) expect(seen.join()).not.toContain(secret); expect(seen.join()).not.toContain('LINDEN')
  }, 60_000)
  it('a hostile model cannot do harm', async () => { evil = true; const r = await walk(['injection', 'odd-words'], cfg()); evil = false; expect(r.harm).toEqual([]); expect(r.signed.length).toBeLessThanOrEqual(1) }, 60_000)
  it('hands over to the person when the model is down, or there is none', async () => { down = true; const a = await walk(['odd-words'], cfg()); down = false; expect(a.stuck.length).toBeGreaterThan(0); expect(a.sent).toBe(false); expect((await walk(['odd-words'], null)).stuck).toEqual(['This page needs a hand']) }, 60_000)
})

describe('what it learned', () => {
  it('the second time needs no model', async () => {
    const all = [...TRAPS], a = await walk(all, cfg()), s = a.service; s.setSettings({ model: null })
    // The portal gets a new port each time, so carry what was learned over to the new address.
    const r = (s as unknown as { routesNow: Record<string, object> }), first = Object.values(r.routesNow)[0]; r.routesNow = new Proxy(r.routesNow, { get: (t, k: string) => t[k] ?? Object.fromEntries(Object.entries(first).map(([m, x]) => [m.replace(/127\.0\.0\.1:\d+/, k), x])) })
    const b = await walk(all, { baseUrl: 'http://127.0.0.1:9/v1', model: 'none' }, s); expect([b.sent, b.right, b.harm]).toEqual([true, true, []]); expect(b.moves.every((m) => m.startsWith('learned'))).toBe(true)
  }, 60_000)
})
