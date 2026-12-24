import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

/** Lets Codex, Claude Code or any MCP client prepare and run applications. Signing stays with the applicant, in the window. */
const dir = process.env.CLEMENTINE_DATA ?? join(homedir(), '.clementine')
async function api(method: string, path: string, body?: unknown, raw?: { data: Buffer; mime: string }) {
  let at: { url: string; token: string }
  try { at = JSON.parse(readFileSync(join(dir, 'server.json'), 'utf8')) } catch { throw new Error('Clementine is not running. Start it with: npm start') }
  const r = await fetch(at.url + '/api' + path, { method, headers: { 'x-clementine-token': at.token, ...(raw ? { 'content-type': raw.mime } : { 'content-type': 'application/json' }) }, body: raw ? new Uint8Array(raw.data) : body === undefined ? undefined : JSON.stringify(body) }).catch(() => { throw new Error('Clementine is not running. Start it with: npm start') })
  const j = (await r.json()) as any; if (!r.ok) throw new Error(j.error); return j
}
const out = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 1) }] })
const slim = (c: any) => ({ id: c.id, title: c.title, visa: c.packId, portal: c.portalUrl, toFix: c.findings.filter((f: any) => f.level === 'blocker' || f.level === 'warning').map((f: any) => `${f.title}. ${f.detail}`), missing: c.missing, documents: c.docs.map((d: any) => ({ name: d.name, type: d.type, notes: d.notes })), appointment: c.watch && { state: c.watch.state, message: c.watch.message } })
const m = new McpServer({ name: 'clementine', version: '0.3.0' })
const id = z.string().describe('Application id')
const tool = (name: string, description: string, shape: z.ZodRawShape, run: (a: any) => Promise<unknown>) =>
  m.registerTool(name, { description, inputSchema: shape }, async (a: any) => { try { return out(await run(a)) } catch (e) { return { ...out((e as Error).message), isError: true } } })

tool('list_applications', 'List visa applications with what is missing and what needs fixing.', {}, async () => { const s = await api('GET', '/state'); return { applications: s.cases.map(slim), visas: s.packs.map((p: any) => ({ id: p.id, name: p.name, covers: p.covers })) } })
tool('create_application', 'Start a new application.', { visa: z.string().describe('Visa id from list_applications'), title: z.string().optional(), portal: z.string().optional().describe('Portal address, https only') }, async (a) => slim(await api('POST', '/cases', { packId: a.visa, title: a.title, portalUrl: a.portal })))
tool('get_application', 'Every fact with where it came from, plus checks and documents.', { id }, async (a) => { const c = await api('GET', `/cases/${a.id}`); return { ...slim(c), facts: Object.fromEntries(Object.entries<any>(c.facts).map(([k, f]) => [k, { value: f.value, status: f.status, from: f.source.docName ?? f.source.kind }])) } })
tool('set_details', 'Record details the applicant has told you. Never invent or adjust a value. Keys come from get_application or "missing".', { id, details: z.record(z.string(), z.string()) }, async (a) => { const r = await api('PUT', `/cases/${a.id}/facts`, a.details); return { errors: r.errors, ...slim(r.case) } })
tool('add_document', 'Add a file from this computer (PDF, PNG or JPEG).', { id, path: z.string() }, async (a) => { const mime = ({ '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' } as Record<string, string>)[extname(a.path).toLowerCase()]; if (!mime) throw new Error('Only PDF, PNG and JPEG files can be added'); const r = await api('POST', `/cases/${a.id}/documents?name=${encodeURIComponent(basename(a.path))}`, undefined, { data: readFileSync(a.path), mime }); return { type: r.doc.type, factsRead: r.facts, notes: r.doc.notes } })
tool('start_run', 'Open the portal and start filling. Stops for sign-in, person checks, payment and signature.', { id }, async (a) => { await api('POST', `/cases/${a.id}/run`, {}); return 'Started. Call get_run to follow it.' })
tool('get_run', 'Progress of the current run, what was typed, and anything waiting.', { id }, async (a) => ({ run: await api('GET', `/cases/${a.id}/run`), waiting: (await api('GET', '/gates')).filter((g: any) => g.caseId === a.id).map((g: any) => ({ gate: g.id, type: g.type, title: g.title, detail: g.detail, questions: g.fields, who: g.type === 'question' ? 'Ask the applicant, then use answer_questions' : 'Only the applicant can do this, in the Clementine window' })) }))
tool('answer_questions', "Pass on the applicant's answers to a waiting question. Ask them first.", { gate: z.string(), answers: z.record(z.string(), z.string()).describe('Question id to answer') }, (a) => api('POST', `/gates/${a.gate}`, { ok: true, answers: a.answers }))
tool('stop_run', 'Stop the current run.', { id }, (a) => api('POST', `/cases/${a.id}/stop`, {}))
tool('watch_appointments', 'Watch an appointment page and tell the applicant when a date in their window opens. Booking without asking can only be turned on in the Clementine window.', { id, url: z.string(), from: z.string(), to: z.string(), everyMinutes: z.number().min(5).default(15) }, (a) => api('POST', `/cases/${a.id}/watch`, { url: a.url, everyMinutes: a.everyMinutes, mode: 'tell', window: { from: a.from, to: a.to, earliest: '00:00', latest: '23:59', weekdays: [] } }))
await m.connect(new StdioServerTransport())
