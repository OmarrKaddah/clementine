import { useSyncExternalStore } from 'react'
import type { Fact } from '../../src/domain/facts.ts'
import type { Auto, CaseDoc, Gate, Note, Run, Watch } from '../../src/domain/case.ts'
import type { Opinion } from '../../src/application/opinion.ts'
import type { Finding } from '../../src/domain/audit.ts'
import type { Booking, TripNeeds } from '../../src/domain/bookings.ts'
import type { Pack } from '../../src/domain/packs.ts'
import type { LocalView } from '../../src/infrastructure/localmodel.ts'
export type { LocalView }

export type ShownFact = Fact & { shown: string }
export interface CaseView { id: string; title: string; packId: string; portalUrl: string; createdAt: string; docs: CaseDoc[]; notes: Note[]; watch?: Watch; lastRun?: Run; opinion?: Opinion & { stale: boolean }; facts: Record<string, ShownFact>; conflicts: { key: string; options: ShownFact[] }[]; findings: Finding[]; missing: string[]; trip: TripNeeds; auto?: Auto; bookings?: Booking[]; plan?: Record<string, string> }
export interface FactMeta { key: string; label: string; type: string; group: string; question: string; options?: { value: string; label: string }[] }
export interface SettingsView { model: { preset: string; baseUrl: string; model: string; apiKey?: string; local?: boolean } | null; crossCheck: boolean; pace: number; welcomed?: boolean; updates?: boolean; channels: { kind: 'ntfy' | 'telegram' | 'webhook'; url?: string; token?: string; chatId?: string; replies?: boolean }[] }
export interface State { ready: boolean; online: boolean; cases: CaseView[]; packs: Pack[]; facts: FactMeta[]; docTypes: Record<string, string>; presets: { id: string; name: string; baseUrl: string; local: boolean; needsKey: boolean }[]; settings: SettingsView; gates: Gate[]; runs: Record<string, Run | null>; demo: boolean; local: LocalView; system: SystemView }
export interface SystemView { version: string; repo: string; addOn: string; update: { version: string; url: string } | null; windows: boolean; dir: string; passphrase: boolean; chrome: boolean }

let state = { ready: false, online: true, cases: [], packs: [], facts: [], gates: [], runs: {}, docTypes: {}, presets: [], settings: { model: null, crossCheck: true, pace: 0, channels: [] }, demo: false, local: { phase: 'none', model: null, got: 0, total: 0, offers: [], memory: 0, free: 0, possible: true }, system: { version: '', repo: '', addOn: '', update: null, windows: false, dir: '', passphrase: false, chrome: false } } as State
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

export async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const file = body instanceof Blob
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: file ? { 'content-type': body.type || 'application/octet-stream' } : { 'content-type': 'application/json' }, body: file ? body : body === undefined ? undefined : JSON.stringify(body) }) } catch { throw new Error('Clementine is not running. Start it again, then try once more.') }
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j as T
}

export const setChrome = (chrome: boolean) => { if (state.system.chrome !== chrome) set({ system: { ...state.system, chrome } }) }
let ws: WebSocket, frameSink: ((b: Blob) => void) | null = null, watching = ''
const tell = (m: unknown) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)) }
export const live = { watch(id: string, sink: (b: Blob) => void) { watching = id; frameSink = sink; tell({ watch: id }); return () => { frameSink = null; watching = '' } }, input(id: string, input: unknown) { tell({ id, input }) } }
async function load() { set({ ...(await call<Partial<State>>('GET', '/state')), ready: true, online: true }) }
export function connect() {
  ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/live'); ws.binaryType = 'blob'
  ws.onopen = () => { void load(); if (watching) tell({ watch: watching }) }
  ws.onclose = () => { set({ online: false }); setTimeout(connect, 1500) }
  ws.onmessage = (m) => {
    if (m.data instanceof Blob) return frameSink?.(m.data)
    const e = JSON.parse(m.data)
    if (e.type === 'case') set({ cases: state.cases.some((c) => c.id === e.case.id) ? state.cases.map((c) => (c.id === e.case.id ? e.case : c)) : [e.case, ...state.cases] })
    if (e.type === 'case-removed') set({ cases: state.cases.filter((c) => c.id !== e.id) })
    if (e.type === 'run') set({ runs: { ...state.runs, [e.run.caseId]: e.run.booking && !['running', 'waiting', 'yours'].includes(e.run.state) ? state.cases.find((c) => c.id === e.run.caseId)?.lastRun ?? null : e.run } })
    if (e.type === 'gate') set({ gates: [...state.gates.filter((g) => g.id !== e.gate.id), e.gate] })
    if (e.type === 'gate-closed') set({ gates: state.gates.filter((g) => g.id !== e.id) })
    if (e.type === 'settings') set({ settings: e.settings })
    if (e.type === 'local') set({ local: e.local })
  }
}
