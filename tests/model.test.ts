import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mapPage } from '../src/application/mapping.ts'
import { DEFAULT_SETTINGS, type Deps, type Learned } from '../src/application/ports.ts'
import { OpenAiCompatible } from '../src/infrastructure/llm.ts'
import { converse } from '../src/application/assistant.ts'
import { toField } from '../bench/labels.ts'
import { makeService } from './helpers.ts'

let srv: Server, url: string, seen: string[] = [], reply: (body: any) => unknown = () => ({}), strictOk = true
beforeAll(async () => {
  srv = createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { seen.push(b); const j = JSON.parse(b); if (j.response_format && !strictOk) { r.writeHead(400); return void r.end('no schema support') } r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: '<think>hm</think>' + JSON.stringify(reply(j)) } }] })) }) })
  await new Promise<void>((r) => srv.listen(0, r)); url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`
})
afterAll(() => srv.close())
const deps = (store: Learned = {}): Deps => { const llm = new OpenAiCompatible({ baseUrl: url, model: 'test' }); return { emit() {}, notify() {}, routes: { get: () => [], add() {}, later() {} }, llm: () => llm, settings: () => DEFAULT_SETTINGS, learned: { get: (s, k) => store[s]?.[k], put: (s, k, v) => { (store[s] ??= {})[k] = v } } } }
const F = (label: string, id: number, section = 'About you') => toField(['t', section, label, 'text', null], id)
const sig = () => new AbortController().signal

describe('model use', () => {
  it('one call per new page, none the second time', async () => {
    reply = (b) => ({ fields: JSON.parse(b.messages[1].content).fields.map((f: any) => ({ id: f.id, key: /moniker/.test(f.question) ? 'identity.surname' : 'identity.givenNames' })) })
    const d = deps(), fields = [F('Clan moniker', 1), F('Given names', 2)]
    const a = await mapPage('x', fields, d, sig()); expect(a.maps.get(1)).toMatchObject({ key: 'identity.surname', via: 'model' }); expect(d.llm()!.calls).toBe(1)
    const b = await mapPage('x', fields, d, sig()); expect(b.maps.get(1)!.via).toBe('learned'); expect(d.llm()!.calls).toBe(1)
  })
  it('asks the applicant when model and matcher disagree', async () => { reply = () => ({ fields: [{ id: 1, key: 'identity.placeOfBirth' }] }); expect((await mapPage('x', [F('Surname', 1)], deps(), sig())).disputed.has(1)).toBe(true) })
  it('ignores keys that do not exist, and other people', async () => {
    reply = () => ({ fields: [{ id: 1, key: 'bank.password' }, { id: 2, key: 'identity.surname' }] })
    const r = await mapPage('x', [F('Clan moniker', 1), F('Surname', 2, 'Legal guardian')], deps(), sig()); expect(r.maps.get(1)!.key).toBeNull(); expect(r.maps.get(2)!.key).toBeNull()
  })
  it('falls back for servers without JSON schema support', async () => { strictOk = false; reply = () => ({ ok: 1 }); expect(await new OpenAiCompatible({ baseUrl: url, model: 't' }).json('s', 'u', {})).toEqual({ ok: 1 }); strictOk = true })
  it('keeps working when the model is down', async () => { const d = deps(); d.llm = () => new OpenAiCompatible({ baseUrl: 'http://127.0.0.1:9', model: 't' }); expect((await mapPage('x', [F('Surname', 1)], d, sig())).maps.get(1)!.key).toBe('identity.surname') })
  it('mapping requests carry no personal values', async () => {
    seen = []; reply = () => ({ fields: [] }); await mapPage('x', [{ ...F('Clan moniker', 1), value: 'LINDEN' }], deps(), sig()); expect(seen.join()).toContain('Clan moniker'); expect(seen.join()).not.toContain('LINDEN')
  })
  it('the assistant can only set what the person typed', async () => {
    const s = makeService(), c = s.create('schengen'), llm = new OpenAiCompatible({ baseUrl: url, model: 't' })
    reply = () => ({ text: 'Done', set: [{ key: 'contact.city', value: 'Giza' }, { key: 'work.employer', value: 'Invented Ltd' }], command: null })
    const r = await converse('I live in Giza', s.pack(s.get(c.id)), s.get(c.id), [], llm); expect(r.set).toEqual([{ key: 'contact.city', value: 'Giza' }])
  })
  it('the command line works with no model', async () => {
    const s = makeService(), c = s.create('schengen'); await s.say(c.id, 'my phone is +44 20 7946 0000'); expect(s.get(c.id).sheet.facts['contact.phone'].value).toBe('+44 20 7946 0000')
    await s.say(c.id, 'arrival date: 4 March 2027'); expect(s.get(c.id).sheet.facts['trip.arrival'].value).toBe('2027-03-04')
  })
})
import { extractJson as cutShort } from '../src/infrastructure/llm.ts'
it('keeps the whole entries of a list that was cut short', () => { expect(cutShort('{"facts":[{"key":"a","value":"1"},{"key":"b","val')).toEqual({ facts: [{ key: 'a', value: '1' }] }); expect(() => cutShort('{"facts":[{"key":"a"')).toThrow() })
