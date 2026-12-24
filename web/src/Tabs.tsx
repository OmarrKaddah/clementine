import { useRef, useState } from 'react'
import { call, useStore, type CaseView, type FactMeta } from './api.ts'
import { useAct } from './Gates.tsx'

function Edit({ c, m, value, done, auto }: { c: CaseView; m: FactMeta; value: string; done?: () => void; auto?: boolean }) {
  const [v, setV] = useState(value), [err, setErr] = useState('')
  const save = async (x: string) => { if (x === value) return done?.(); try { const r = await call<{ errors: Record<string, string> }>('PUT', `/cases/${c.id}/facts`, { [m.key]: x }); if (r.errors[m.key]) setErr(r.errors[m.key]); else { setErr(''); done?.() } } catch (e) { setErr((e as Error).message) } }
  const opts = m.options ?? (m.type === 'bool' ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : null)
  return <span className="edit">{opts ? <select aria-label={m.label} autoFocus={auto} value={v} onChange={(e) => { setV(e.target.value); void save(e.target.value) }}><option value="">Choose one</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    : <input aria-label={m.label} autoFocus={auto} type={m.type === 'date' ? 'date' : 'text'} value={v} placeholder={m.type === 'country' ? 'Country name' : m.type === 'phone' ? '+44 20 7946 0000' : ''} onChange={(e) => setV(e.target.value)} onBlur={() => void save(v)} onKeyDown={(e) => { if (e.key === 'Enter') void save(v); if (e.key === 'Escape') done?.() }} />}{err && <span className="bad" role="alert">{err}</span>}</span>
}

export function Details({ c }: { c: CaseView }) {
  const { facts } = useStore(), [open, setOpen] = useState(''), meta = (k: string) => facts.find((f) => f.key === k)!
  const groups = [...new Set(facts.map((f) => f.group))].map((g) => ({ g, rows: facts.filter((f) => f.group === g && c.facts[f.key]) })).filter((x) => x.rows.length)
  const raw = (k: string) => { const f = c.facts[k]; return typeof f.value === 'boolean' ? (f.value ? 'yes' : 'no') : meta(k).type === 'country' ? f.shown : String(f.value) }
  return (
    <div className="details">
      {c.conflicts.map((x) => <section key={x.key} className="conflict"><h2>Which {meta(x.key).label.toLowerCase()} is right?</h2><div className="row">{x.options.map((o) => <button key={o.shown + (o.source.kind === 'document' ? o.source.docId : '')} onClick={() => void call('PUT', `/cases/${c.id}/facts`, { [x.key]: o.value })}>{o.shown}<em>{o.source.kind === 'document' ? o.source.docName : ''}</em></button>)}</div></section>)}
      {c.missing.length > 0 && <section className="needed"><h2>{c.missing.length} {c.missing.length === 1 ? 'detail' : 'details'} still to give</h2><p>Upload documents first and most of these fill themselves.</p><div className="grid">{c.missing.map((k) => <label key={k}><span>{meta(k).question}</span><Edit c={c} m={meta(k)} value="" /></label>)}</div></section>}
      {groups.map(({ g, rows }) => <section key={g}><h2>{g}</h2><table className="facts"><tbody>{rows.map((m) => { const f = c.facts[m.key], s = f.source; return (
        <tr key={m.key}><th scope="row">{m.label}</th><td>{open === m.key ? <Edit c={c} m={m} value={raw(m.key)} done={() => setOpen('')} auto /> : <button className="value" title="Change this" onClick={() => setOpen(m.key)}>{f.shown}</button>}</td>
          <td className="from">{s.kind === 'document' ? <span title={s.quote}>{s.docName}{s.check ? `. ${s.check}` : ''}</span> : s.kind === 'user' ? 'You' : `From ${s.from.map((k) => meta(k).label.toLowerCase()).join(' and ')}`}</td></tr>) })}</tbody></table></section>)}
      <Companion c={c} />
    </div>
  )
}

export function Documents({ c }: { c: CaseView }) {
  const { docTypes, packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!, pick = useRef<HTMLInputElement>(null), [want, setWant] = useState(''), [over, setOver] = useState(false), [reading, setReading] = useState<string[]>([]), [errors, setErrors] = useState<string[]>([])
  const add = async (files: Iterable<File>, type = '') => { setErrors([]); for (const f of files) { setReading((r) => [...r, f.name]); try { await call('POST', `/cases/${c.id}/documents?name=${encodeURIComponent(f.name)}${type ? `&type=${type}` : ''}`, f) } catch (e) { setErrors((x) => [...x, (e as Error).message]) } setReading((r) => r.filter((n) => n !== f.name)) } }
  const extra = c.docs.filter((d) => !pack.documents.some((p) => p.type === d.type))
  const row = (d: CaseView['docs'][number]) => <div className="file" key={d.id}><a href={`/api/cases/${c.id}/documents/${d.id}`} target="_blank" rel="noreferrer">{d.name}</a><button className="quiet" onClick={() => void call('DELETE', `/cases/${c.id}/documents/${d.id}`)}>Remove</button>{d.arabic && <Translation c={c} d={d} />}{d.notes.map((n) => <p className="bad" key={n}>{n}</p>)}</div>
  return (
    <div className={`documents ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files) }}>
      <div className="drop"><h2>Drop everything here at once</h2><p>PDF, PNG or JPEG. Clementine works out which is which and reads the details. Files stay encrypted on this computer{' '}until a portal asks for them.</p><button onClick={() => { setWant(''); pick.current!.click() }}>Choose files</button><input ref={pick} type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => { void add([...e.target.files!], want); e.target.value = '' }} /></div>
      {reading.length > 0 && <p role="status">Reading {reading[0]}</p>}{errors.map((e) => <p className="bad" role="alert" key={e}>{e}</p>)}
      <table className="wanted"><tbody>{pack.documents.map((p) => { const have = c.docs.filter((d) => d.type === p.type); return <tr key={p.type}><th scope="row">{docTypes[p.type]}<small>{p.level === 'required' ? 'Required' : 'Helpful'}</small></th><td>{have.length ? have.map(row) : <p>{p.why}</p>}</td><td>{!have.length && <button className="quiet" onClick={() => { setWant(p.type); pick.current!.click() }}>Add</button>}</td></tr> })}{extra.map((d) => <tr key={d.id}><th scope="row">{docTypes[d.type]}</th><td>{row(d)}</td><td /></tr>)}</tbody></table>
    </div>
  )
}

/** Arabic beside English. Lines that failed a check come first, and any line can be corrected. */
function Translation({ c, d }: { c: CaseView; d: CaseView['docs'][number] }) {
  const { settings } = useStore(), { error, busy, act } = useAct(), [lines, setLines] = useState<{ from: string; to: string; doubt?: string }[] | null>(null), at = `/cases/${c.id}/documents/${d.id}/translation`, load = async () => setLines(await call('GET', at))
  return <div className="translation">
    {!d.translated ? <button disabled={busy || !settings.model} title={settings.model ? '' : 'Choose a model in Settings first'} onClick={() => act(async () => { await call('POST', at); await load() })}>{busy ? 'Translating' : 'Translate to English'}</button>
      : <div className="row"><button onClick={() => (lines ? setLines(null) : act(load))}>{lines ? 'Hide the translation' : 'Check the translation'}</button><a className="button plain" href={`/api${at}.pdf`} target="_blank" rel="noreferrer">Open as PDF</a>{d.translated.doubts > 0 && <span className="need">{d.translated.doubts} {d.translated.doubts === 1 ? 'line needs' : 'lines need'} a look</span>}</div>}
    {!settings.model && !d.translated && <p>Translating needs a model. Choose one in Settings.</p>}{error && <p className="bad" role="alert">{error}</p>}
    {lines && <><p>Many consulates want a certified translation. Ask yours before you rely on this one.</p><ol>{lines.map((l, n) => ({ ...l, n })).sort((a, b) => Number(!!b.doubt) - Number(!!a.doubt) || a.n - b.n).map((l) => <li key={l.n} className={l.doubt ? 'doubt' : ''}><p lang="ar" dir="rtl">{l.from}</p><input aria-label="English" defaultValue={l.to} onBlur={(e) => { const v = e.target.value; if (v.trim() && v !== l.to) act(async () => { await call('PUT', at, { line: l.n, text: v }); await load() }) }} />{l.doubt && <small>{l.doubt}</small>}</li>)}</ol></>}
  </div>
}

/** A second model plays the strict officer. Each point has to quote the file. */
function Second({ c }: { c: CaseView }) {
  const { settings } = useStore(), { error, busy, act } = useAct(), o = c.opinion
  return <section className="second"><h2>Second opinion</h2>
    <p>{o ? (o.items.length ? 'A second AI read your file like a strict officer. These are its doubts, each with the words it is about.' : 'A second AI read your file like a strict officer and found nothing to question. It can miss things.') : 'Let a second AI read your file like a strict officer and look for reasons to refuse it.'}{o?.stale && ' Your file has changed since.'}</p>
    {o && o.items.length > 0 && <ul>{o.items.map((x, i) => <li key={i}><b>{x.title}</b><p>{x.detail}</p>{x.quotes.map((q, k) => <blockquote key={k}>{q.text}<cite>{q.where === 'details' ? 'Your details' : q.where}</cite></blockquote>)}</li>)}</ul>}
    <div className="row"><button disabled={busy || !settings.model} onClick={() => act(() => call('POST', `/cases/${c.id}/opinion`))}>{busy ? 'Reading your file' : o ? 'Ask again' : 'Get a second opinion'}</button>{!settings.model && <span>Choose a model in Settings first.</span>}</div>{error && <p className="bad" role="alert">{error}</p>}</section>
}

export function Checks({ c }: { c: CaseView }) {
  const { packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!
  const sets = [['blocker', 'Fix before you apply'], ['warning', 'Worth a look'], ['waiting', 'Waiting for details'], ['pass', 'Passed']] as const
  return <div className="checks">{sets.map(([l, title]) => { const f = c.findings.filter((x) => x.level === l); return f.length > 0 && <section key={l} className={l}><h2>{title}</h2><ul>{f.map((x) => <li key={x.id}><b>{x.title}</b><p>{x.detail}{x.source && <> <a href={x.source} target="_blank" rel="noreferrer">Where this rule comes from</a></>}</p></li>)}</ul></section> })}
    <Second c={c} />
    <section><h2>About this visa</h2><p>{pack.summary}</p><p>{pack.fee.text}{pack.fee.source && <> <a href={pack.fee.source} target="_blank" rel="noreferrer">Official page</a></>}</p><p className="soft">Rules last checked {new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(Date.parse(pack.checkedOn))}. Consulates change them and may ask for more. Passing every check does not mean the visa will be granted.</p></section></div>
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function Appointments({ c }: { c: CaseView }) {
  const { packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!, w = c.watch, today = new Date().toISOString().slice(0, 10), plus = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
  const [f, setF] = useState(() => ({ url: w?.url ?? pack.appointments ?? '', from: w?.window.from ?? plus(3), to: w?.window.to ?? plus(45), earliest: w?.window.earliest ?? '08:00', latest: w?.window.latest ?? '17:00', weekdays: w?.window.weekdays ?? [], every: w?.everyMinutes ?? 15, mode: w?.mode ?? 'tell' })), { error, busy, act } = useAct()
  const on = w && ['watching', 'found'].includes(w.state), time = (s?: string) => (s ? new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')
  return (
    <div className="appointments">
      {w && <section className={`watch ${w.state}`}><h2>{w.message}</h2>{w.reference && <p>Reference {w.reference}</p>}<p>{w.checks} {w.checks === 1 ? 'check' : 'checks'} so far.{w.lastCheck && ` Last at ${time(w.lastCheck)}.`}{w.nextCheck && ` Next at ${time(w.nextCheck)}.`}</p><div className="row">{on && <button onClick={() => void call('POST', `/cases/${c.id}/watch/stop`)}>Stop watching</button>}{['needs-you', 'stopped'].includes(w.state) && <button onClick={() => void call('POST', `/cases/${c.id}/watch/resume`)}>Resume</button>}</div></section>}
      <form onSubmit={(e) => { e.preventDefault(); act(() => call('POST', `/cases/${c.id}/watch`, { url: f.url, everyMinutes: f.every, mode: f.mode, window: { from: f.from, to: f.to, earliest: f.earliest, latest: f.latest, weekdays: f.weekdays } })) }}>
        <h2>{w ? 'Change what suits you' : 'Watch for an appointment'}</h2>
        <label><span>Address of the appointment page</span><input required value={f.url} placeholder="https://" onChange={(e) => setF({ ...f, url: e.target.value })} /></label>
        <div className="pair"><label><span>First day</span><input type="date" min={today} required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label><label><span>Last day</span><input type="date" min={f.from} required value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label><label><span>Not before</span><input type="time" value={f.earliest} onChange={(e) => setF({ ...f, earliest: e.target.value })} /></label><label><span>Not after</span><input type="time" value={f.latest} onChange={(e) => setF({ ...f, latest: e.target.value })} /></label></div>
        <fieldset><legend>Days that work (leave empty for any)</legend><div className="choices">{DAYS.map((d, i) => <label key={d} className={f.weekdays.includes(i) ? 'on' : ''}><input type="checkbox" checked={f.weekdays.includes(i)} onChange={() => setF({ ...f, weekdays: f.weekdays.includes(i) ? f.weekdays.filter((x) => x !== i) : [...f.weekdays, i] })} />{d}</label>)}</div></fieldset>
        <fieldset><legend>When one opens</legend><div className="choices stack"><label className={f.mode === 'tell' ? 'on' : ''}><input type="radio" name="mode" checked={f.mode === 'tell'} onChange={() => setF({ ...f, mode: 'tell' })} />Tell me, and I will book it</label><label className={f.mode === 'book' ? 'on' : ''}><input type="radio" name="mode" checked={f.mode === 'book'} onChange={() => setF({ ...f, mode: 'book' })} />Book the earliest one that fits, without asking again</label></div></fieldset>
        <label><span>Check every</span><select value={f.every} onChange={(e) => setF({ ...f, every: +e.target.value })}>{[5, 10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></label>
        <p className="soft">Some visa centres do not allow automated checks and may block an account for it. Read the site's terms. Clementine never checks faster than every 5 minutes and stops when the site refuses.</p>
        {error && <p className="bad" role="alert">{error}</p>}<button className="primary" disabled={busy}>{on ? 'Save and restart' : 'Start watching'}</button>
      </form>
    </div>
  )
}

function Companion({ c }: { c: CaseView }) {
  const { error, busy, act } = useAct(), [name, setName] = useState('')
  return <section className="companion"><h2>Is someone travelling with you?</h2><p>They get their own application with the same dates, bookings and home address. Everything else starts empty.</p>
    <form className="row" onSubmit={(e) => { e.preventDefault(); act(async () => { const v = await call<CaseView>('POST', `/cases/${c.id}/companion`, { title: name }); location.hash = v.id }) }}><input aria-label="Name for their application" placeholder="Name for their application" required value={name} onChange={(e) => setName(e.target.value)} /><button disabled={busy || !name.trim()}>Add them</button></form>{error && <p className="bad" role="alert">{error}</p>}</section>
}

export function Paper({ c }: { c: CaseView }) {
  const { error, busy, act } = useAct(), pick = useRef<HTMLInputElement>(null), [r, setR] = useState<{ filled: { question: string; typed: string }[]; left: string[] } | null>(null)
  return <section className="paperform"><h2>Is the form a PDF?</h2><p>Choose the blank form from the embassy. Clementine fills what your file covers and leaves the signature and any declaration to you.</p>
    <div className="row"><button disabled={busy} onClick={() => pick.current!.click()}>{busy ? 'Filling the form' : 'Choose the blank form'}</button>{r && <a className="button" href={`/api/cases/${c.id}/paper`} download>Save the filled form</a>}<input ref={pick} type="file" hidden accept=".pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(async () => { setR(null); setR(await call('POST', `/cases/${c.id}/paper`, f)) }) }} /></div>
    {error && <p className="bad" role="alert">{error}</p>}
    {r && <><div className="answers"><table><caption>{r.filled.length} {r.filled.length === 1 ? 'answer' : 'answers'} filled. Compare them with your documents.</caption><tbody>{r.filled.map((x, i) => <tr key={i}><th scope="row">{x.question}</th><td>{x.typed}</td></tr>)}</tbody></table></div>{r.left.length > 0 && <p><b>Yours to fill:</b> {r.left.join(', ')}.</p>}</>}
  </section>
}
