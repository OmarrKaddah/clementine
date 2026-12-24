import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/bricolage-grotesque/standard.css'
import './styles.css'
import { call, connect, useStore, type CaseView, type SettingsView } from './api.ts'
import { GateCard, useAct } from './Gates.tsx'
import { Portal } from './Portal.tsx'
import { Clementine, Fruit, Postcard, Scene } from './Scene.tsx'
import { Sheet, useProgress } from './Sheet.tsx'
import { HandsFree } from './HandsFree.tsx'
import { Trip } from './Trip.tsx'
import { About, ChromeSetup, FreeModel, Welcome, YourData } from './Setup.tsx'
import { Appointments, Checks, Details, Documents, Paper } from './Tabs.tsx'

type Tab = 'details' | 'documents' | 'trip' | 'checks' | 'portal' | 'appointments'
const busyRun = (s?: string) => !!s && ['running', 'waiting', 'yours'].includes(s)

function Say({ c, mood }: { c: CaseView; mood: 'calm' | 'busy' | 'ask' | 'happy' }) {
  const { settings } = useStore(), [t, setT] = useState(''), [wait, setWait] = useState(false), [open, setOpen] = useState(false), end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [c.notes.length, open])
  const last = c.notes.at(-1)
  return (
    <div className={`say ${open ? 'open' : ''}`}><Clementine mood={wait ? 'busy' : mood} size={52} /><div>
      {open && c.notes.length > 0 && <div className="notes">{c.notes.map((n, i) => <p key={i} className={n.who}>{n.text}</p>)}<div ref={end} /></div>}
      {!open && last?.who === 'clementine' && <button className="last" title="Open the conversation" onClick={() => setOpen(true)}>{last.text}</button>}
      <form onSubmit={async (e) => { e.preventDefault(); if (!t.trim()) return; const x = t; setT(''); setWait(true); await call('POST', `/cases/${c.id}/say`, { text: x }).catch(() => setT(x)); setWait(false) }}>
        <input aria-label="Ask or tell Clementine" value={t} onFocus={() => c.notes.length > 1 && setOpen(true)} onChange={(e) => setT(e.target.value)} placeholder={settings.model ? 'Ask anything, or tell it a detail' : 'Try "my phone is +44 20 7946 0000" or "what is missing"'} />
        <button disabled={wait || !t.trim()}>{wait ? 'Thinking' : 'Send'}</button>{open && <button type="button" className="quiet" onClick={() => setOpen(false)}>Close</button>}
      </form></div>
    </div>
  )
}

function Application({ c }: { c: CaseView }) {
  const st = useStore(), run = st.runs[c.id] ?? null, gates = st.gates.filter((g) => g.caseId === c.id), pack = st.packs.find((p) => p.id === c.packId)!
  const [tab, setTab] = useState<Tab>(busyRun(run?.state) ? 'portal' : c.docs.length ? 'details' : 'documents'), { error, busy, act } = useAct(), [addr, setAddr] = useState(false)
  const booking = useRef(false); useEffect(() => { if (booking.current && !run?.booking) setTab('trip'); booking.current = !!run?.booking }, [run?.booking])
  const start = (resume = false) => act(async () => { await call('POST', `/cases/${c.id}/run`, { resume }); setTab('portal') }), halted = !!run?.at && ['stopped', 'failed'].includes(run.state) && run.ledger.length > 0
  const going = busyRun(run?.state), bad = c.findings.filter((f) => f.level === 'blocker').length, tabs: [Tab, string, number][] = [['documents', 'Documents', 0], ['details', 'Details', c.missing.length + c.conflicts.length], ['trip', 'Trip', c.trip.ready ? Number(!!c.trip.nights) + Number(c.trip.flight) : 0], ['checks', 'Checks', bad], ['portal', 'Portal', 0], ['appointments', 'Appointment', c.watch && ['found', 'needs-you'].includes(c.watch.state) ? 1 : 0]]
  return (
    <main>
      <Sheet c={c} visa={pack.name} run={run} compact={tab === 'portal' && going} marked={gates.length > 0} add={() => setTab('documents')}>
        {going ? <button onClick={() => void call('POST', `/cases/${c.id}/stop`)}>Stop</button> : <div className="row">{halted && <button className="primary" disabled={busy} onClick={() => start(true)}>Carry on where it stopped</button>}<button className={halted ? '' : 'primary'} disabled={busy || !c.portalUrl} onClick={() => start()}>{halted ? 'Start again' : run ? 'Fill it again' : 'Fill the application'}</button></div>}
      </Sheet>
      {error && <p className="bad" role="alert">{error}</p>}
      {(!going || c.auto?.on) && <HandsFree key={c.id} c={c} />}
      {gates.map((g) => <GateCard key={g.id} g={g} run={run} here={tab === 'portal'} toPortal={() => { setTab('portal'); setTimeout(() => document.querySelector<HTMLElement>('.screen')?.scrollIntoView({ behavior: 'smooth' }), 50) }} />)}
      <nav className="tabs" aria-label="Application">{tabs.map(([k, l, n]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}{n > 0 && <i>{n}</i>}</button>)}</nav>
      <div className="body">
        {tab === 'details' && <Details c={c} />}{tab === 'documents' && <Documents c={c} />}{tab === 'trip' && <Trip c={c} toPortal={() => setTab('portal')} />}{tab === 'checks' && <Checks c={c} />}{tab === 'portal' && <Portal c={c} run={run} />}{tab === 'appointments' && <Appointments key={c.id} c={c} />}
        {tab === 'portal' && !going && <Paper c={c} />}
        {tab === 'portal' && !going && <form className="address" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('u'); act(async () => { await call('PATCH', `/cases/${c.id}`, { portalUrl: v }); setAddr(false) }) }}>{addr || !c.portalUrl ? <><label><span>Address of the official portal</span><input name="u" defaultValue={c.portalUrl} placeholder="https://" /></label><button>Save</button></> : <p>Portal: {c.portalUrl.replace(/^https?:\/\//, '')} <button type="button" className="quiet" onClick={() => setAddr(true)}>Change</button></p>}</form>}
      </div>
      <Say c={c} mood={gates.length ? 'ask' : going ? 'busy' : run?.state === 'done' ? 'happy' : 'calm'} />
    </main>
  )
}

function New({ open }: { open: (id: string) => void }) {
  const { packs, demo, settings } = useStore(), [pack, setPack] = useState(packs[0]?.id ?? ''), [url, setUrl] = useState(''), [title, setTitle] = useState(''), { error, busy, act } = useAct(), p = packs.find((x) => x.id === pack)
  return (
    <main className="new"><Scene stage="desk"><h1>Where are you going?</h1><p>Pick a place. I'll do the paperwork.</p></Scene>
      {!settings.model && <section className="connect"><Clementine mood="ask" size={52} /><div><h2>Connect an AI model first</h2><p>I need one to find my way through unfamiliar portals, translate documents and look for mistakes. It can run on your own computer. Without one I only know the common forms.</p></div><a className="button" href="#settings">Set it up</a></section>}
      <form onSubmit={(e) => { e.preventDefault(); act(async () => open((await call<CaseView>('POST', '/cases', { packId: pack, title, portalUrl: url })).id)) }}>
        <div className="visas" role="radiogroup" aria-label="Visa">{packs.map((x) => <label key={x.id} className={pack === x.id ? 'on' : ''}><input type="radio" name="pack" checked={pack === x.id} onChange={() => { setPack(x.id); setUrl('') }} /><Postcard id={x.id} /><b>{x.name}</b><span>{x.summary}</span></label>)}</div>
        {p && !p.practice && <label><span>Official portal</span><input list="portals" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={p.portals[0]?.url} /><datalist id="portals">{p.portals.map((x) => <option key={x.url} value={x.url}>{x.name}</option>)}</datalist><small>Copy it from the embassy's own website. Clementine types your details only on this address, unless you approve another.</small></label>}
        <label><span>Name for this application</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Berlin in March" /></label>
        {error && <p className="bad" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy || !pack}>Start this application</button>{demo && <button type="button" disabled={busy} onClick={() => act(async () => open((await call<CaseView>('POST', '/demo')).id))}>{busy ? 'Reading seven documents' : 'Try it with a made-up traveller'}</button>}</div>
      </form></main>
  )
}

function Settings() {
  const { settings, presets } = useStore(), [s, setS] = useState<SettingsView>(settings), [test, setTest] = useState(''), { error, busy, act } = useAct(), m = s.model?.preset === 'builtin' ? null : s.model, preset = presets.find((p) => p.id === m?.preset)
  // The free model switches itself on when its download ends. This page must not switch it off again when it saves.
  useEffect(() => setS((x) => ({ ...x, model: settings.model, welcomed: settings.welcomed, updates: settings.updates })), [settings.model?.preset, settings.model?.model, settings.updates])
  const save = (x = s) => call<SettingsView>('PUT', '/settings', x)
  return (
    <main className="settings"><h1 className="plain">Settings</h1>
      <form onSubmit={(e) => { e.preventDefault(); setTest(''); act(async () => { setS(await save()); setTest('Saved') }) }}>
        <section><h2>Model</h2><p>It finds the way through portals nobody has seen, reads messy documents, translates and argues with your file. For filling forms it is sent the questions, never your answers. For reading documents and chatting it is sent their contents.</p>
          <FreeModel />
          <details className="other" open={!!m}><summary>Use an API key or your own server</summary>
          <label><span>Provider</span><select value={m?.preset ?? ''} onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); setS({ ...s, model: p ? { preset: p.id, baseUrl: p.baseUrl, model: m?.preset === p.id ? m.model : '' } : null }) }}><option value="">None</option><optgroup label="On your computer">{presets.filter((p) => p.local).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup><optgroup label="Hosted">{presets.filter((p) => !p.local).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup></select></label>
          {m && <><label><span>Model name</span><input required value={m.model} placeholder={preset?.local ? 'The name your server lists' : 'provider/model'} onChange={(e) => setS({ ...s, model: { ...m, model: e.target.value } })} /></label><label><span>Address</span><input required value={m.baseUrl} onChange={(e) => setS({ ...s, model: { ...m, baseUrl: e.target.value } })} /></label>{(preset?.needsKey || m.preset === 'custom') && <label><span>API key</span><input type="password" autoComplete="off" value={m.apiKey ?? ''} onChange={(e) => setS({ ...s, model: { ...m, apiKey: e.target.value } })} /></label>}
            <label className="check"><input type="checkbox" checked={s.crossCheck} onChange={(e) => setS({ ...s, crossCheck: e.target.checked })} /><span>Double-check every match the first time a form is seen</span></label>
            <div className="row"><button type="button" disabled={busy || !m.model} onClick={() => act(async () => { setTest(''); setS(await save()); const r = await call<{ ok: boolean; ms: number }>('POST', '/settings/test'); setTest(r.ok ? `Works. Answered in ${(r.ms / 1000).toFixed(1)} seconds.` : 'It answered, but got a simple match wrong. Try a larger model.') })}>Test the model</button></div></>}
          {m && preset && !preset.local && <p>{preset.name} will receive the text of your documents when it reads or translates them.</p>}</details>
        </section>
        <section><h2>Use it in your own Chrome</h2><p>Some portals only let you in through a browser they know. Clementine then works through the whole application there. You sign in, pass any check that you are a person, pay and approve.</p><ChromeSetup /></section>
        <section><h2>Pace</h2><label><span>When filling a page</span><select value={s.pace} onChange={(e) => setS({ ...s, pace: +e.target.value })}><option value={0}>All at once</option><option value={150}>Quick, one at a time</option><option value={600}>Slow enough to follow</option></select></label></section>
        <section><h2>Tell me when something needs me</h2><p>Messages say what to do and never include your details, unless you turn on answering from Telegram.</p>
          {s.channels.map((ch, i) => { const up = (p: object) => setS({ ...s, channels: s.channels.map((x, j) => (j === i ? { ...x, ...p } : x)) }); return <div className="channel" key={i}><select aria-label="Channel" value={ch.kind} onChange={(e) => up({ kind: e.target.value })}><option value="ntfy">ntfy</option><option value="telegram">Telegram</option><option value="webhook">Webhook</option></select>{ch.kind === 'telegram' ? <><input aria-label="Bot token" type="password" placeholder="Bot token" value={ch.token ?? ''} onChange={(e) => up({ token: e.target.value })} /><input aria-label="Chat id" placeholder="Chat id" value={ch.chatId ?? ''} onChange={(e) => up({ chatId: e.target.value })} /><label className="check"><input type="checkbox" checked={!!ch.replies} onChange={(e) => up({ replies: e.target.checked })} /><span>Answer questions from this chat. The question and your answer then pass through Telegram. Signing stays here.</span></label></> : <input aria-label="Address" placeholder={ch.kind === 'ntfy' ? 'https://ntfy.sh/your-private-topic' : 'https://'} value={ch.url ?? ''} onChange={(e) => up({ url: e.target.value })} />}<button type="button" className="quiet" onClick={() => setS({ ...s, channels: s.channels.filter((_, j) => j !== i) })}>Remove</button></div> })}
          <button type="button" onClick={() => setS({ ...s, channels: [...s.channels, { kind: 'ntfy', url: '' }] })}>Add a channel</button></section>
        <section><h2>What Clementine will not do</h2><p>It does not solve person checks, enter passwords or card details, or send anything without your signature. These are not settings.</p></section>
        {error && <p className="bad" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy}>Save settings</button><span role="status">{test}</span></div>
      </form><YourData /><About /></main>
  )
}

/** The dial on a luggage tag. */
function Ready({ c }: { c: CaseView }) { const { runs } = useStore(); return <Fruit done={useProgress(c, runs[c.id] ?? null)} size={26} /> }

function App() {
  const s = useStore(), [at, setAt] = useState(() => location.hash.slice(1)), go = (x: string) => { location.hash = x; setAt(x) }
  useEffect(() => { const f = () => setAt(location.hash.slice(1)); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (!s.ready) return <p className="loading"><Fruit spin size={56} />{s.online ? 'Opening your file' : 'Clementine is not running. Start it again and this page comes back.'}</p>
  if (!s.settings.welcomed && !s.cases.length && at !== 'settings') return <div className="app alone">{!s.online && <p className="offline" role="alert">Clementine stopped. Start it again and this page comes back.</p>}<Welcome done={() => go('new')} /></div>
  const c = s.cases.find((x) => x.id === at) ?? (at === '' ? s.cases[0] : undefined)
  return (
    <div className="app">
      <aside className="rail"><a className="mark" href="#" onClick={(e) => { e.preventDefault(); go('') }}><Clementine mood={s.gates.length ? 'ask' : 'calm'} size={38} />Clementine</a>
        <nav aria-label="Applications">{s.cases.map((x) => { const need = s.gates.some((g) => g.caseId === x.id), r = s.runs[x.id]; return <button key={x.id} className="tag" aria-current={c?.id === x.id ? 'page' : undefined} onClick={() => go(x.id)}><Ready c={x} /><b>{x.title}</b><span className={need ? 'need' : ''}>{need ? 'Needs you' : r && busyRun(r.state) ? r.now : r?.state === 'done' ? 'Sent' : x.missing.length ? `${x.missing.length} details to give` : 'Ready to fill'}</span></button> })}</nav>
        <div className="rail-end"><button aria-current={at === 'new' ? 'page' : undefined} onClick={() => go('new')}>New application</button>{s.system.update && <a href={s.system.update.url} target="_blank" rel="noreferrer">Version {s.system.update.version} is out</a>}<button aria-current={at === 'settings' ? 'page' : undefined} onClick={() => go('settings')}>Settings</button></div></aside>
      {!s.online && <p className="offline" role="alert">Clementine stopped. Start it again and this page comes back.</p>}
      {at === 'settings' ? <Settings /> : c ? <Application key={c.id} c={c} /> : <New open={go} />}
    </div>
  )
}
connect()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
