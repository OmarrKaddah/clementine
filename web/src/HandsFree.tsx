import { useState } from 'react'
import { call, useStore, type CaseView } from './api.ts'
import { useAct } from './Gates.tsx'

/** One set of limits, one button. Everything inside the limits happens without asking. */
export function HandsFree({ c }: { c: CaseView }) {
  const { packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!, a = c.auto, plus = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), { error, busy, act } = useAct()
  const [f, setF] = useState(() => ({ stayUrl: a?.stayUrl || (pack.practice ? 'sandbox:/stay' : ''), maxPrice: String(a?.maxPrice || 1000), currency: a?.currency ?? 'EUR', send: a?.send ?? false, url: a?.slots?.url ?? pack.appointments ?? '', from: a?.slots?.from ?? plus(3), to: a?.slots?.to ?? plus(45) }))
  if (a?.on) return <section className="hands on" aria-live="polite"><b>Running hands-free</b><span>{a.step}</span><button onClick={() => void call('POST', `/cases/${c.id}/stop`)}>Stop</button></section>
  return (
    <details className="hands"><summary><b>Hands-free</b><span>{a?.step && a.step !== 'Starting' ? a.step : 'Set your limits once and let it run from booking to appointment.'}</span></summary>
      <form onSubmit={(e) => { e.preventDefault(); act(() => call('POST', `/cases/${c.id}/auto`, { stayUrl: c.trip.nights || !c.trip.ready ? f.stayUrl : '', maxPrice: +f.maxPrice, currency: f.currency, send: f.send, slots: f.url ? { url: f.url, from: f.from, to: f.to } : null })) }}>
        <p>It asks for every missing detail once, at the start. After that it stops only for a password, a CAPTCHA, a card payment, a legal declaration, or anything outside these limits.</p>
        {(c.trip.nights || !c.trip.ready) && <><label><span>Where to book your stay (leave empty to skip)</span><input value={f.stayUrl} placeholder="The hotel's booking page" onChange={(e) => setF({ ...f, stayUrl: e.target.value })} /></label>
          <label><span>Book without asking up to</span><span className="cap"><input type="number" min="0" value={f.maxPrice} aria-label="Highest total" onChange={(e) => setF({ ...f, maxPrice: e.target.value })} /><select aria-label="Currency" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{['EUR', 'USD', 'GBP', 'EGP', 'SAR', 'AED'].map((x) => <option key={x}>{x}</option>)}</select></span><small>Only with free cancellation until a decision can be expected, and nothing to pay now. Zero means always ask.</small></label></>}
        <label><span>Appointment page (leave empty to skip)</span><input value={f.url} placeholder="https://" onChange={(e) => setF({ ...f, url: e.target.value })} /></label>
        {f.url && <div className="days"><label><span>First day that suits</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label><label><span>Last day</span><input type="date" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label></div>}
        <label className="check"><input type="checkbox" checked={f.send} onChange={(e) => setF({ ...f, send: e.target.checked })} /><span>Send the application without showing me first, if every answer matches my file and the page has no declaration to sign.</span></label>
        {error && <p className="bad" role="alert">{error}</p>}<button className="primary" disabled={busy || !c.portalUrl}>Run it hands-free</button>
      </form></details>
  )
}
