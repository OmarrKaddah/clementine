import { longDate } from '../../src/domain/calendar.ts'
import { useState } from 'react'
import type { Gate, Run } from '../../src/domain/case.ts'
import { call, useStore } from './api.ts'
import { Clementine } from './Scene.tsx'

function useAct() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  return { error, busy, act: (f: () => Promise<unknown>) => { setBusy(true); setError(''); f().catch((e) => setError(e.message)).finally(() => setBusy(false)) } }
}
export { useAct }

function Questions({ g }: { g: Gate }) {
  const [a, setA] = useState<Record<string, string>>(() => Object.fromEntries(g.fields!.map((f) => [f.id, f.value ?? '']))), { error, busy, act } = useAct()
  return (
    <form onSubmit={(e) => { e.preventDefault(); act(() => call('POST', `/gates/${g.id}`, { ok: true, answers: a })) }}>
      <h2>{g.title}</h2>{g.fields!.length > 1 ? <p>{g.detail}</p> : g.fields![0].error ? null : <p>The answer is kept in your file, so you are only asked once.</p>}
      {g.fields!.map((f, i) => (
        <div className="ask" key={f.id}>
          {g.fields!.length > 1 && <label htmlFor={f.id}>{f.title}</label>}
          {f.error && <p className="bad">{f.error}</p>}
          {f.input === 'choice' && f.options.length <= 5 ? <div className="choices" role="radiogroup" aria-label={f.title}>{f.options.map((o) => <label key={o} className={a[f.id] === o ? 'on' : ''}><input type="radio" name={f.id} checked={a[f.id] === o} onChange={() => setA({ ...a, [f.id]: o })} />{o}</label>)}</div>
            : f.input === 'choice' ? <select id={f.id} aria-label={f.title} value={a[f.id]} onChange={(e) => setA({ ...a, [f.id]: e.target.value })}><option value="">Choose one</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
              : <input id={f.id} aria-label={f.title} type={f.input === 'date' ? 'date' : 'text'} autoFocus={i === 0} value={a[f.id]} onChange={(e) => setA({ ...a, [f.id]: e.target.value })} />}
        </div>
      ))}
      {error && <p className="bad" role="alert">{error}</p>}
      <button className="primary" disabled={busy || g.fields!.some((f) => f.required && !a[f.id])}>Continue</button>
    </form>
  )
}

function Sign({ g, run }: { g: Gate; run: Run | null }) {
  const { error, busy, act } = useAct(), s = g.sign!, pages = [...new Set(run?.ledger.map((e) => e.page) ?? [])]
  const unproved = run?.ledger.filter((e) => e.unproved) ?? []
  return (
    <div className="signing">
      <h2>{g.title}</h2><p>{g.detail}</p>
      {s.terms && <dl className="terms"><div><dt>Price</dt><dd>{s.terms.price ?? 'Not shown on this page'}</dd></div><div><dt>Free to cancel until</dt><dd>{longDate(s.terms.cancelBy!)}</dd></div><div><dt>Pay now</dt><dd>{s.terms.payNow === null ? 'The page does not say' : s.terms.payNow ? 'Yes' : 'Nothing'}</dd></div></dl>}{s.terms && <blockquote>{s.terms.quote}</blockquote>}
      {s.warnings.map((w) => <p className="bad" key={w}>{w}</p>)}
      {unproved.length > 0 && <p>Marked answers were read from a scan and nothing else confirms them. Compare them with the original.</p>}
      <div className="answers">{pages.map((p) => <table key={p}><caption>{p}</caption><tbody>{run!.ledger.filter((e) => e.page === p).map((e) => <tr key={e.id} className={e.unproved ? 'unproved' : ''}><th scope="row">{e.question}</th><td>{e.typed}</td><td className="from">{e.from}</td></tr>)}</tbody></table>)}</div>
      {s.blanks.length > 0 && <p><b>Left blank:</b> {s.blanks.join(', ')}.</p>}
      {s.declarations.map((d) => <blockquote key={d}>{d}</blockquote>)}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={() => act(() => call('POST', `/gates/${g.id}`, { ok: true, hash: s.hash }))}>{s.terms ? 'Approve and press' : 'Sign and press'} "{s.button}"</button><button disabled={busy} onClick={() => act(() => call('POST', `/gates/${g.id}`, { ok: false }))}>Change something first</button></div>
    </div>
  )
}

export function GateCard({ g, run, here, toPortal }: { g: Gate; run: Run | null; here: boolean; toPortal: () => void }) {
  const { error, busy, act } = useAct(), { system } = useStore(), better = (g.type === 'refused' || g.type === 'captcha') && !run?.own && !run?.booking
  const answer = (ok: boolean) => act(() => call('POST', `/gates/${g.id}`, { ok }))
  return (
    <section className={`gate ${g.type} ${here && !['question', 'sign', 'host'].includes(g.type) ? 'slim' : ''}`} aria-live="polite"><Clementine mood={g.type === 'sign' ? 'happy' : 'ask'} size={56} /><div className="note">
      {g.type === 'question' ? <Questions key={g.id} g={g} /> : g.type === 'sign' ? <Sign g={g} run={run} /> : <>
        <h2>{g.title}</h2><p>{g.detail}</p>{error && <p className="bad" role="alert">{error}</p>}
        <div className="row">
          {g.type === 'host' ? <><button className="primary" disabled={busy} onClick={() => answer(true)}>Yes, that is the right site</button><button disabled={busy} onClick={() => answer(false)}>No, stop here</button></>
            : <>{better && (system.chrome ? <button className="primary" disabled={busy} onClick={() => act(() => call('POST', `/cases/${g.caseId}/chrome`))}>Carry on in my Chrome</button> : <a className="button" href="#settings">Set up my Chrome</a>)}{!here && <button className={better ? '' : 'primary'} onClick={toPortal}>Go to the page</button>}<button disabled={busy} onClick={() => answer(true)}>I have done it</button></>}
        </div></>}</div>
    </section>
  )
}
