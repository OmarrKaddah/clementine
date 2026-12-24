import { useEffect, useRef, useState } from 'react'
import { call, setChrome, useStore } from './api.ts'
import { useAct } from './Gates.tsx'
import { Clementine, Fruit, Scene } from './Scene.tsx'

const gb = (n: number) => `${(n / 1e9).toFixed(1)} GB`
const BUSY = ['engine', 'download', 'checking', 'starting']
const WORDS: Record<string, string> = { engine: 'Getting the engine', download: 'Downloading', checking: 'Checking the file', starting: 'Starting it. The first time can take a minute' }

/** One button for a model that runs on this computer. */
export function FreeModel() {
  const { local, settings } = useStore(), { error, busy, act } = useAct(), [pick, setPick] = useState(''), used = settings.model?.preset === 'builtin', going = BUSY.includes(local.phase)
  const best = [...local.offers].reverse().find((o) => o.fits && o.memory <= local.memory * 0.6) ?? local.offers[0], chosen = local.offers.find((o) => o.id === (pick || local.model || best?.id)); if (!chosen) return null
  if (!local.possible) return <p>The free model does not run on this kind of computer yet. Use a hosted model below.</p>
  const name = local.offers.find((o) => o.id === local.model)?.name, ratio = local.total ? local.got / local.total : 0
  if (going) return <div className="getting" role="status"><Fruit done={ratio} spin={local.phase !== 'download'} size={62} /><div><b>{WORDS[local.phase]}</b><p>{local.phase === 'download' ? `${gb(local.got)} of ${gb(local.total)}. You can carry on with your application meanwhile.` : name}</p></div>{local.phase !== 'starting' && <button type="button" onClick={() => void call('POST', '/local/cancel')}>Pause</button>}</div>
  if (local.model && used && local.phase !== 'failed') return <div className="getting"><Fruit done={1} size={62} /><div><b>{name} is ready</b><p>{local.on ? `Running on this computer's ${local.on}. Nothing it reads leaves here.` : 'It starts when it is needed. Nothing it reads leaves this computer.'}</p></div><button type="button" disabled={busy} onClick={() => act(() => call('DELETE', '/local'))}>Remove</button></div>
  return <div className="free">
    <div className="offers" role="radiogroup" aria-label="Model">{local.offers.map((o) => <label key={o.id} className={chosen.id === o.id ? 'on' : ''}><input type="radio" name="offer" checked={chosen.id === o.id} onChange={() => setPick(o.id)} /><span><b>{o.name}</b> {o.about} {gb(o.bytes)} download.{!o.fits && ` It needs about ${o.memory} GB of memory and this computer has ${local.memory}.`}</span></label>)}</div>
    {(error || local.error) && <p className="bad" role="alert">{error || local.error}</p>}
    <button type="button" className="primary" disabled={busy} onClick={() => act(() => call('POST', '/local', { id: chosen.id }))}>{chosen.have ? 'Use this model' : local.got > 0 && local.phase !== 'none' ? 'Carry on downloading' : 'Get the free model'}</button>
  </div>
}

/** Three steps in Chrome. The key travels inside the folder, so there is nothing to copy across. */
export function ChromeSetup() {
  const { system } = useStore(), [note, setNote] = useState(''), copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); setNote(`${what} copied`) } catch { setNote('Select the text and copy it') } }
  useLive()
  if (system.chrome) return <div className="getting"><Clementine mood="happy" size={56} /><div><b>Connected to your Chrome</b><p>Portals now open there, in a tab of their own. Click that page at any time to take over.</p></div></div>
  return <ol className="steps">
    <li><span>Open Chrome's extensions page and turn on <b>Developer mode</b>, top right.</span><span className="path"><code>chrome://extensions</code><button type="button" onClick={() => void copy('chrome://extensions', 'Address')}>Copy</button></span></li>
    <li><span>Press <b>Load unpacked</b> and choose this folder.</span><span className="path"><code>{system.addOn}</code><button type="button" onClick={() => void copy(system.addOn, 'Folder')}>Copy</button><button type="button" onClick={() => void call('POST', '/system/folder')}>Show it</button></span></li>
    <li><span>Click the puzzle piece in Chrome, then Clementine, and press <b>Let it work here</b>. This page says "Connected" when it worked.</span></li>
    {note && <p role="status">{note}</p>}
  </ol>
}
/** Asks now and then whether Chrome has connected. */
function useLive() { useEffect(() => { const t = setInterval(() => void call<{ live: boolean }>('GET', '/companion').then((r) => setChrome(r.live)).catch(() => {}), 2000); return () => clearInterval(t) }, []) }

export function YourData() {
  const { system } = useStore(), { error, busy, act } = useAct(), [done, setDone] = useState(''), [open, setOpen] = useState<'' | 'backup' | 'restore' | 'lock' | 'wipe'>(''), [a, setA] = useState(''), [b, setB] = useState(''), file = useRef<HTMLInputElement>(null)
  const go = (k: typeof open) => { setOpen(open === k ? '' : k); setA(''); setB(''); setDone('') }, end = (t: string) => { setOpen(''); setA(''); setB(''); setDone(t) }
  const pass = (label: string, v: string, set: (x: string) => void, now = false) => <label><span>{label}</span><input type="password" autoComplete={now ? 'current-password' : 'new-password'} value={v} onChange={(e) => set(e.target.value)} /></label>
  return <section className="data"><h2>Your data</h2><p>Everything is in {system.dir}, encrypted. {system.passphrase ? 'It is locked with your passphrase.' : 'The key is in the same folder, so set a passphrase if other people use this computer.'} Portal sign-ins kept by the built-in browser are not covered by the passphrase.</p>
    <div className="row"><button type="button" onClick={() => go('lock')}>{system.passphrase ? 'Change or remove the passphrase' : 'Set a passphrase'}</button><button type="button" onClick={() => go('backup')}>Back up</button><button type="button" onClick={() => go('restore')}>Restore</button><button type="button" disabled={busy} onClick={() => act(async () => { await call('POST', '/sign-out'); end('Signed out of every portal') })}>Sign out of all portals</button><button type="button" onClick={() => go('wipe')}>Delete everything</button></div>
    {open === 'lock' && <form onSubmit={(e) => { e.preventDefault(); act(async () => { await call('POST', '/passphrase', { old: a, next: b }); location.reload() }) }}>{system.passphrase && pass('Current passphrase', a, setA, true)}{pass(system.passphrase ? 'New passphrase. Leave empty to remove it' : 'Passphrase, at least 8 characters', b, setB)}<p>Clementine asks for it each time it starts. Nobody can recover it for you, so keep it somewhere safe.</p><button className="primary" disabled={busy || (!system.passphrase && b.length < 8)}>{busy ? 'Locking your file' : 'Save'}</button></form>}
    {open === 'backup' && <form onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await fetch('/api/backup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passphrase: a }) }); if (!r.ok) throw new Error((await r.json()).error); const u = URL.createObjectURL(await r.blob()), l = document.createElement('a'); l.href = u; l.download = `clementine-${new Date().toLocaleDateString('sv')}.backup`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); end('Saved to your downloads') }) }}>{pass('Passphrase for this backup, at least 8 characters', a, setA)}<p>One locked file with your applications and documents. Settings and API keys are left out.</p><button className="primary" disabled={busy || a.length < 8}>Save a backup</button></form>}
    {open === 'restore' && <form onSubmit={(e) => { e.preventDefault(); const f = file.current?.files?.[0]; if (f) act(async () => { const r = await fetch('/api/restore', { method: 'POST', headers: { 'x-passphrase': encodeURIComponent(a) }, body: f }), j = await r.json(); if (!r.ok) throw new Error(j.error); end(`${j.added} ${j.added === 1 ? 'application' : 'applications'} added${j.kept ? `, ${j.kept} already here` : ''}`) }) }}><label><span>Backup file</span><input type="file" required ref={file} /></label>{pass('Its passphrase', a, setA, true)}<button className="primary" disabled={busy || !a}>Restore</button></form>}
    {open === 'wipe' && <form onSubmit={(e) => { e.preventDefault(); act(async () => { await call('DELETE', '/everything'); location.hash = ''; location.reload() }) }}><label><span>This deletes every application, document, sign-in and setting on this computer. It cannot be undone. Type DELETE to go on.</span><input value={a} onChange={(e) => setA(e.target.value)} /></label><button className="danger" disabled={busy || a !== 'DELETE'}>Delete everything</button></form>}
    {error && <p className="bad" role="alert">{error}</p>}{done && <p role="status">{done}</p>}</section>
}

export function About() {
  const { system, settings } = useStore(), { error, busy, act } = useAct(), [note, setNote] = useState(''), [report, setReport] = useState('')
  return <section><h2>About</h2><p>Clementine {system.version}.{system.update && <> <a href={system.update.url} target="_blank" rel="noreferrer">Version {system.update.version} is out</a>.</>}</p>
    {system.repo && <label className="check"><input type="checkbox" checked={settings.updates !== false} onChange={(e) => act(() => call('PUT', '/settings', { updates: e.target.checked }))} /><span>Look on GitHub once a day for a new version. Nothing about you is sent.</span></label>}
    <div className="row">{system.repo && <button type="button" disabled={busy} onClick={() => act(async () => { const r = await call<{ update: unknown }>('POST', '/system/update'); setNote(r.update ? 'A new version is out' : 'You have the latest version') })}>Check now</button>}
      {system.windows && <button type="button" disabled={busy} onClick={() => act(async () => { await call('POST', '/system/shortcut'); setNote('The icon is on your desktop') })}>Put an icon on my desktop</button>}
      <button type="button" onClick={() => act(async () => setReport((await call<{ text: string }>('GET', '/system/report')).text))}>Problem report</button>
      <button type="button" onClick={() => act(async () => { await call('POST', '/system/quit') })}>Quit Clementine</button><span role="status">{note}</span></div>
    {report && <label><span>Nothing here is sent anywhere. Read it, then copy it into your report.</span><textarea readOnly rows={12} value={report} onFocus={(e) => e.target.select()} /></label>}
    {error && <p className="bad" role="alert">{error}</p>}</section>
}

/** The first morning at the desk. */
export function Welcome({ done }: { done: () => void }) {
  const { settings, local, system } = useStore(), ready = settings.model || BUSY.includes(local.phase)
  const go = async () => { await call('PUT', '/settings', { welcomed: true }); done() }
  return <main className="welcome"><Scene stage="desk"><h1>Let's get you out of here</h1><p>Hello. I'm Clementine. Two things to set up first.</p></Scene>
    <section><h2>Give me a brain</h2><p>I need an AI model to find my way through portals I don't know, read messy documents and translate. This one is free and runs on your computer, so your papers stay here.</p><FreeModel />
      {!ready && <p>Have an API key, or a model server of your own? <a href="#settings">Use that instead</a>.</p>}</section>
    <section><h2>Let me into your Chrome</h2><p>Many visa sites only trust a browser they know. In yours, I work in a tab of my own while you watch. You sign in, pay and approve. This one is optional, and you can add it later in Settings.</p><ChromeSetup /></section>
    <div className="row"><button className="primary" onClick={() => void go()}>{ready || system.chrome ? 'Start travelling' : 'Skip for now'}</button><span>{ready ? '' : 'Without a model I only know the common forms.'}</span></div></main>
}
