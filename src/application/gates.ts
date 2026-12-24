import { randomUUID } from 'node:crypto'
import type { Gate } from '../domain/case.ts'
import type { Deps } from './ports.ts'

export type Answer = { ok: boolean; answers?: Record<string, string>; hash?: string }
/** Everything that needs the applicant goes through here, one queue for every case. */
export class Gates {
  private open = new Map<string, { gate: Gate; done: (a: Answer) => void }>()
  constructor(private deps: Pick<Deps, 'emit' | 'notify'>) {}
  list = () => [...this.open.values()].map((x) => x.gate)
  ask(g: Omit<Gate, 'id' | 'openedAt'>, signal: AbortSignal, solved?: (signal: AbortSignal) => Promise<boolean>): Promise<Answer> {
    const gate: Gate = { ...g, id: randomUUID(), openedAt: new Date().toISOString() }
    return new Promise((resolve, reject) => {
      const stop = new AbortController()
      const finish = (a: Answer) => { cleanup(); resolve(a) }
      const abort = () => { cleanup(); reject(signal.reason ?? new Error('stopped')) }
      const cleanup = () => { stop.abort(); signal.removeEventListener('abort', abort); this.open.delete(gate.id); this.deps.emit({ type: 'gate-closed', id: gate.id }) }
      if (signal.aborted) return reject(signal.reason)
      this.open.set(gate.id, { gate, done: finish }); signal.addEventListener('abort', abort)
      this.deps.emit({ type: 'gate', gate }); this.deps.notify({ title: gate.title, body: 'Open Clementine to continue.', urgent: gate.type === 'slot' || gate.type === 'otp', question: gate.type === 'question' })
      if (solved) void (async () => { while (!stop.signal.aborted) { await new Promise((r) => setTimeout(r, 600)); if (!stop.signal.aborted && (await solved(stop.signal).catch(() => false))) return finish({ ok: true }) } })()
    })
  }
  answer(id: string, a: Answer): boolean {
    const g = this.open.get(id); if (!g) return false
    if (g.gate.type === 'sign' && a.ok && a.hash !== g.gate.sign!.hash) throw new Error('The form changed since you reviewed it. Review it again.')
    g.done(a); return true
  }
}
