import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serve } from '../src/interface/http.ts'
import { startSandbox, type Sandbox } from '../sandbox/portal.ts'
import { makeService, tmp } from './helpers.ts'

let web: Awaited<ReturnType<typeof serve>>, s: ReturnType<typeof makeService>, box: Sandbox, dir: string, mcp: Client
beforeAll(async () => {
  box = await startSandbox(); s = makeService({ sandboxUrl: box.url }); web = await serve({ service: s, port: 0, webDir: join(import.meta.dirname, '..', 'dist') })
  dir = tmp(); writeFileSync(join(dir, 'server.json'), JSON.stringify({ url: web.url, token: web.token }))
  mcp = new Client({ name: 't', version: '1' }); await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '..', 'bin', 'clementine.js'), 'mcp'], env: { ...process.env, CLEMENTINE_DATA: dir } as Record<string, string> }))
}, 30_000)
afterAll(async () => { await mcp.close(); await s.close(); await web.close(); await box.close() })
const call = async (name: string, args = {}) => { const r = (await mcp.callTool({ name, arguments: args })) as any; return { err: r.isError as boolean | undefined, v: JSON.parse(r.content[0].text) } }

describe('local server', () => {
  it('refuses callers without the token', async () => { expect((await fetch(web.url + '/api/state')).status).toBe(401) })
  it('refuses other websites even with the cookie', async () => { expect((await fetch(web.url + '/api/state', { headers: { cookie: `clementine=${web.token}`, origin: 'https://evil.example' } })).status).toBe(401) })
  it('does not serve files outside the interface', async () => { const t = await (await fetch(web.url + '/..%2f..%2fpackage.json')).text(); expect(t).not.toContain('"name": "clementine"') })
  it('explains bad input', async () => { const r = await fetch(web.url + '/api/cases', { method: 'POST', headers: { 'x-clementine-token': web.token, 'content-type': 'application/json' }, body: '{"packId":"schengen","portalUrl":"file:///etc/passwd"}' }); expect(r.status).toBe(422); expect((await r.json()).error).toMatch(/https/) })
  it('never returns a saved key', async () => { s.setSettings({ model: { preset: 'custom', baseUrl: 'http://127.0.0.1:9/v1', model: 'x', apiKey: 'sk-secret' } }); const t = await (await fetch(web.url + '/api/state', { headers: { 'x-clementine-token': web.token } })).text(); expect(t).not.toContain('sk-secret'); s.setSettings({ model: null }) })
})
describe('MCP', () => {
  it('prepares an application but cannot sign it', async () => {
    expect((await mcp.listTools()).tools.length).toBeGreaterThanOrEqual(9)
    const c = (await call('create_application', { visa: 'norvania', title: 'Via MCP' })).v
    expect((await call('set_details', { id: c.id, details: { 'identity.surname': 'Linden', 'contact.email': 'nope' } })).v.errors['contact.email']).toMatch(/not a valid/)
    await call('start_run', { id: c.id })
    await expect.poll(async () => (await call('get_run', { id: c.id })).v.waiting[0]?.type, { timeout: 8000 }).toBe('signin')
    const w = (await call('get_run', { id: c.id })).v.waiting[0]; const r = await call('answer_questions', { gate: w.gate, answers: {} })
    expect(r.err).toBe(true); expect(r.v).toMatch(/Only the applicant/); await call('stop_run', { id: c.id })
  }, 30_000)
})
