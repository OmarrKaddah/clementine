import { useEffect, useRef } from 'react'
import type { Run } from '../../src/domain/case.ts'
import { Clementine } from './Scene.tsx'
import { call, live, type CaseView } from './api.ts'

const W = 1280, H = 860
export function Portal({ c, run }: { c: CaseView; run: Run | null }) {
  const canvas = useRef<HTMLCanvasElement>(null), log = useRef<HTMLOListElement>(null)
  const on = !!run && ['running', 'waiting', 'yours'].includes(run.state)
  useEffect(() => live.watch(c.id, async (b) => { const g = canvas.current?.getContext('2d'); if (!g) return; const i = await createImageBitmap(b); g.drawImage(i, 0, 0, W, H); i.close() }), [c.id, on])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [run?.ledger.length])
  useEffect(() => {
    // Wheel must be non-passive to keep the outer page still while the portal scrolls.
    const el = canvas.current; if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); live.input(c.id, { t: 'wheel', ...at(e), dx: e.deltaX, dy: e.deltaY }) }
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel)
  }, [c.id, on])
  const at = (e: { clientX: number; clientY: number }) => { const r = canvas.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H } }
  const moved = useRef(0)
  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    if (e.key.length === 1) live.input(c.id, { t: 'text', text: e.key }); else if (/^(Backspace|Delete|Enter|Tab|Escape|Home|End|PageUp|PageDown|Arrow\w+)$/.test(e.key)) live.input(c.id, { t: 'key', key: e.shiftKey && e.key === 'Tab' ? 'Shift+Tab' : e.key })
  }
  if (!run) return <div className="blank"><Clementine size={64} /><h2>Nothing running yet</h2><p>Press "Fill the application". The portal opens here and you can watch, or take over at any time by clicking the page.</p></div>
  const s = run.stats
  return (
    <div className="portal">
      <div className={`screen ${run.state}`}>
        <div className="screen-bar"><span className="where">{(() => { try { return new URL(run.ledger.at(-1)?.url ?? run.url).host } catch { return '' } })()}</span><span role="status">{run.now}</span>
          {run.state === 'running' && <button onClick={() => void call('POST', `/cases/${c.id}/take`)}>Take over</button>}
          {run.state === 'yours' && <button className="primary" onClick={() => void call('POST', `/cases/${c.id}/give`)}>Hand back</button>}
        </div>
        {run.own && <div className="blank"><Clementine mood={run.state === 'done' ? 'happy' : run.state === 'waiting' ? 'ask' : 'busy'} size={64} /><h2>{on ? 'Working in your own Chrome' : 'This ran in your own Chrome'}</h2><p>{on ? 'Switch to the tab it opened to watch. Click that page at any time and it lets go.' : 'The tab is yours again.'}</p></div>}
        <canvas hidden={!!run.own} ref={canvas} width={W} height={H} tabIndex={on ? 0 : -1} aria-label="Live view of the portal. Click or type to take over."
          onPointerMove={(e) => { if (on && performance.now() - moved.current > 40) { moved.current = performance.now(); live.input(c.id, { t: 'move', ...at(e) }) } }}
          onPointerDown={(e) => { if (!on) return; e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); live.input(c.id, { t: 'down', ...at(e) }) }}
          onPointerUp={(e) => on && live.input(c.id, { t: 'up', ...at(e) })} onKeyDown={(e) => on && key(e)} onPaste={(e) => on && live.input(c.id, { t: 'text', text: e.clipboardData.getData('text') })} />
        {run.error && <p className="bad">{run.error}</p>}
      </div>
      <aside className="log"><h2>What was typed</h2><p>{s.fields} {s.fields === 1 ? 'answer' : 'answers'} on {s.pages} {s.pages === 1 ? 'page' : 'pages'}. {(s.activeMs / 1000).toFixed(1)} seconds of work, {s.modelCalls} model {s.modelCalls === 1 ? 'call' : 'calls'}.</p>
        <ol ref={log}>{run.ledger.map((e) => <li key={e.id}><span>{e.question}</span><b>{e.typed}</b><em>{e.from}</em></li>)}</ol></aside>
    </div>
  )
}
