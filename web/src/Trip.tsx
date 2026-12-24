import { useState } from 'react'
import { call, useStore, type CaseView } from './api.ts'
import { useAct } from './Gates.tsx'
import { longDate, tripDays } from '../../src/domain/calendar.ts'

export function Trip({ c, toPortal }: { c: CaseView; toPortal: () => void }) {
  const { packs } = useStore(), pack = packs.find((p) => p.id === c.packId)!, t = c.trip, { error, busy, act } = useAct(), [url, setUrl] = useState(pack.practice ? 'sandbox:/stay' : ''), [kind, setKind] = useState('hotel')
  const v = (k: string) => (c.facts[k] ? String(c.facts[k].value) : ''), days = tripDays(v('trip.arrival'), v('trip.departure')), booked = (c.bookings ?? []).filter((b) => b.state === 'booked' || b.state === 'cancelled')
  if (!t.ready) return <div className="details"><section><h2>When are you going?</h2><p>Add your arrival and departure dates under Details. Clementine then works out which bookings and papers this visa still needs.</p></section></div>
  const need = [t.nights && `a place to stay from ${longDate(t.nights.from)} to ${longDate(t.nights.to)}`, t.flight && 'a flight reservation'].filter(Boolean)
  return (
    <div className="details trip">
      <section><h2>{need.length ? 'Still to book' : 'Bookings are complete'}</h2>
        <p>{need.length ? `Your file needs ${need.join(' and ')}.` : 'Your file has a place to stay for every night and a flight reservation.'}{need.length > 0 && t.holdUntil && ` Pick one that stays free to cancel until ${longDate(t.holdUntil)}, when a decision can be expected.`}</p>
        {need.length > 0 && <div className="row">{t.stayLink && <a className="button" href={t.stayLink} target="_blank" rel="noreferrer">Find free-cancellation stays</a>}{t.flight && t.flightLink && <a className="button plain" href={t.flightLink} target="_blank" rel="noreferrer">Look at flights</a>}</div>}
        {t.flight && <p className="soft">Free holds on flights are rare and short. A refundable ticket or an agent's reservation usually works. Do not pay for a fixed ticket before you have the visa.</p>}
      </section>
      {need.length > 0 && <section><h2>Have Clementine book it</h2><p>Paste the page where the hotel or agent takes bookings. Clementine fills in your details, then shows you the price and the last free day to cancel. Nothing is booked until you approve it, and it will not book a rate that cannot be refunded. If the site wants a card, you type it.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); act(async () => { await call('POST', `/cases/${c.id}/bookings`, { url, kind }); toPortal() }) }}><input aria-label="Address of the booking page" required value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} /><select aria-label="What to book" value={kind} onChange={(e) => setKind(e.target.value)}><option value="hotel">Place to stay</option><option value="flight">Flight</option></select><button className="primary" disabled={busy}>Fill it in</button></form>
        <p className="soft">On a big travel site, open it in your own Chrome and press Fill this page in the add-on instead. Those sites often turn automated browsers away.</p>{error && <p className="bad" role="alert">{error}</p>}</section>}
      {booked.length > 0 && <section className="first"><h2>Booked</h2><table className="facts"><tbody>{booked.map((b) => <tr key={b.id}><th scope="row">{b.name ?? (b.kind === 'hotel' ? 'Place to stay' : 'Flight')}</th><td><b>{b.terms?.price ?? ''}</b>{b.reference && <><br />Reference {b.reference}</>}</td><td>{b.state === 'cancelled' ? 'You cancelled this' : b.terms?.cancelBy ? `Free to cancel until ${longDate(b.terms.cancelBy)}` : ''}</td><td className="from">{b.state === 'booked' && <button className="quiet" onClick={() => void call('PATCH', `/cases/${c.id}/bookings/${b.id}`, { state: 'cancelled' })}>I cancelled this</button>}</td></tr>)}</tbody></table>
        <p className="soft">You get a reminder three days before free cancellation ends. If you cancel after the visa is issued, book another place for the same dates: officers at the border can ask where you are staying.</p></section>}
      <section><h2>Papers for the visa</h2><p>Written from your file. A detail that is missing leaves its sentence out. Read them before you sign.</p>
        <div className="row">{([['letter', 'Cover letter'], ['itinerary', 'Itinerary'], ['index', 'Document index']] as const).map(([k, l]) => <a key={k} className="button plain" href={`/api/cases/${c.id}/papers/${k}`} target="_blank" rel="noreferrer">{l}</a>)}</div>
        <h2 className="sub">Your plan, day by day</h2>
        <div className="plan">{days.map((d) => <label key={d}><span>{longDate(d, { weekday: 'short', month: 'short', year: undefined })}</span><input defaultValue={c.plan?.[d] ?? ''} placeholder={d === days[0] ? 'Arrival' : d === days[days.length - 1] ? 'Departure' : ''} onBlur={(e) => { if (e.target.value !== (c.plan?.[d] ?? '')) void call('PUT', `/cases/${c.id}/plan`, { [d]: e.target.value }) }} /></label>)}</div>
      </section>
    </div>
  )
}
