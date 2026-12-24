import { useEffect, useRef } from 'react'
import type { Run } from '../../src/domain/case.ts'
import { useStore, type CaseView } from './api.ts'
import { Fruit, Postmark, Scene, Stamp, type Stage } from './Scene.tsx'

const day = (iso?: string) => (iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(iso)) : '')

const going = (r: Run | null) => !!r && ['running', 'waiting', 'yours'].includes(r.state)

/** How much of what this visa needs is in the file, from 0 to 1. A sent application is whole. */
export function useProgress(c: CaseView, run: Run | null) {
  const { packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!, need = pack.documents.filter((d) => d.level === 'required'), have = need.filter((d) => c.docs.some((x) => x.type === d.type)).length
  return run?.state === 'done' ? 1 : (have + Math.max(0, pack.facts.length - c.missing.length)) / Math.max(1, need.length + pack.facts.length)
}

/** The envelope: one stamp for each document, then a snapshot of every portal page as it was left. */
function Stamps({ c, run, marked, add }: { c: CaseView; run: Run | null; marked: boolean; add: () => void }) {
  const { packs, docTypes } = useStore(), pack = packs.find((p) => p.id === c.packId)!, roll = useRef<HTMLOListElement>(null), on = going(run), pages = run?.frames ?? []
  useEffect(() => { if (pages.length || on) roll.current?.scrollTo({ left: roll.current.scrollWidth, behavior: 'smooth' }) }, [pages.length, on])
  return (
    <ol className="stamps" ref={roll} aria-label="Documents and portal pages">
      {pack.documents.map((p) => { const doc = c.docs.find((d) => d.type === p.type), name = docTypes[p.type]; return <li key={p.type}>{doc ? <a href={`/api/cases/${c.id}/documents/${doc.id}`} target="_blank" rel="noreferrer" title={doc.name}><Stamp type={p.type} have /><span>{name}</span></a> : <button onClick={add}><Stamp type={p.type} have={false} /><span>{name}<small>{p.level === 'required' ? 'Needed' : 'Helps'}</small></span></button>}</li> })}
      {pages.map((t, i) => <li key={i} className="snap"><a href={`/api/cases/${c.id}/frames/${i + 1}`} target="_blank" rel="noreferrer" aria-label={`Open the picture of ${t}`}><i><img src={`/api/cases/${c.id}/frames/${i + 1}?r=${run!.id}`} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} /></i><span>{run!.state === 'done' && i === pages.length - 1 ? 'Sent' : t}</span></a></li>)}
      {on && <li className={`snap now ${marked ? 'marked' : ''}`}><div><i><Fruit done={1} spin={!marked} size={34} /></i><span>{marked ? 'Needs you' : 'Now'}</span></div></li>}
    </ol>
  )
}

export function Sheet({ c, visa, run, compact, marked, add, children }: { c: CaseView; visa: string; run: Run | null; compact: boolean; marked: boolean; add: () => void; children: React.ReactNode }) {
  const s = (k: string) => c.facts[k]?.shown ?? '', v = (k: string) => String(c.facts[k]?.value ?? ''), done = useProgress(c, run), n = c.missing.length, on = going(run), sent = run?.state === 'done'
  const dates = v('trip.arrival') ? `${day(v('trip.arrival'))} to ${day(v('trip.departure')) || '…'}` : ''
  const stage: Stage = sent ? 'peaks' : on || (!n && c.docs.length) ? 'road' : c.docs.length || Object.keys(c.facts).length > 3 ? 'sea' : 'desk'
  const line = sent ? `Sent ${day(run!.endedAt)}.${run!.reference ? ` Reference ${run!.reference}.` : ''}` : on ? (marked ? 'Pulled over for a moment. I need you.' : 'On the road. I have the forms.') : { desk: 'Still at the desk. Hand me your papers and we can go.', sea: `Under way. ${n} ${n === 1 ? 'detail' : 'details'} to go.`, road: 'Bags packed. The road is clear.', peaks: '' }[stage]
  const cell = (label: string, value: string) => <div><dt>{label}</dt><dd className={value ? '' : 'empty'}>{value || 'Not yet known'}</dd></div>
  return (
    <header className={`sheet ${compact ? 'compact' : ''}`}>
      <Scene stage={stage} moving={on && !marked} small={compact} sky={sent ? <Postmark date={day(run!.endedAt).toUpperCase()} /> : null}><h1>{c.title}</h1><p>{line}</p></Scene>
      <div className="ticket"><dl>{cell('Traveller', [s('identity.givenNames'), s('identity.surname')].filter(Boolean).join(' '))}{cell('Travelling on', [s('identity.nationality'), s('passport.number')].filter(Boolean).join(', '))}{cell('Dates', dates)}{cell('Visa', visa)}</dl>
        <div className="stub"><Fruit done={done} spin={on && !marked} size={62} /><div><p>{sent ? 'All of it' : `${Math.floor(done * 100)}% ready`}</p>{children}</div></div></div>
      <Stamps c={c} run={run} marked={marked} add={add} />
    </header>
  )
}
