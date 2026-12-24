import type { ReactNode } from 'react'

/** The journey an application makes: grey desk, open sea, volcano road, high mountains. All artwork is drawn here. */
export type Stage = 'desk' | 'sea' | 'road' | 'peaks'
const W = 1200, H = 360, P = Math.PI * 2 / W

/** A hill line that repeats every 1200 units, so it can roll past without a seam. */
const hills = (base: number, waves: [cycles: number, height: number, shift: number][], step = 20) => { let d = `M0 ${H}`; for (let x = 0; x <= W * 2; x += step) d += `L${x} ${(base - waves.reduce((s, [k, a, p]) => s + a * Math.sin(P * k * x + p), 0)).toFixed(1)}`; return `${d}L${W * 2} ${H}Z` }
/** A peak with a lit face, a shaded face and snow that ends in a ragged line. */
function Peak({ x, y, w, h, snow = 0.42 }: { x: number; y: number; w: number; h: number; snow?: number }) {
  const l = x - w * 0.52, r = x + w * 0.48, top = y - h, at = (t: number, side: number) => [x + (side < 0 ? (l - x) : (r - x)) * t, top + h * t], [ax, ay] = at(snow, -1), [bx, by] = at(snow * 0.9, 1), s = w * 0.05
  return <g><path className="rock" d={`M${l} ${y}L${x} ${top}L${r} ${y}Z`} /><path className="shade" d={`M${x} ${top}L${r} ${y}L${x + w * 0.1} ${y}L${x + w * 0.03} ${y - h * 0.45}L${x + w * 0.07} ${y - h * 0.62}Z`} />
    <path className="snow" d={`M${x} ${top}L${ax} ${ay}l${s} ${-s * 0.5}l${s * 0.7} ${s * 1.5}l${s} ${-s * 1.7}l${s * 0.8} ${s * 2.1}L${x + w * 0.06} ${by - s}l${s * 0.7} ${s * 1.3}L${bx} ${by}Z`} /><path className="snow-shade" d={`M${x} ${top}L${x + w * 0.05} ${y - h * 0.76}L${x + w * 0.035} ${y - h * 0.66}L${x + w * 0.06} ${by - s}l${s * 0.7} ${s * 1.3}L${bx} ${by}Z`} /></g>
}
/** The traveller. Small on purpose: the world is the big thing. */
const Walker = ({ x, y, k = 1, pose = 'stand' }: { x: number; y: number; k?: number; pose?: 'stand' | 'ride' | 'sit' }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} className="walker">
    {pose === 'ride' ? <g className="ride"><path className="coat" d="M-9-13C-12-24-7-35 3-37c8 0 11 6 9 13L8-12Z" /><path className="leg" d="M-6-14L-11-5M6-14L13-5" /><path className="leg" d="M-3-32L-17-26M9-31L21-27" /><path className="bag" d="M-10-36c-6 2-8 12-5 18l8-2 1-14Z" /><circle className="face" cx="7" cy="-43" r="5.5" /><path className="hat" d="M1-43c0-8 12-9 13-1l-1 1Z" /><rect className="board" x="-24" y="-5" width="50" height="3.4" rx="1.7" /><circle className="wheel" cx="-15" cy="0" r="2.6" /><circle className="wheel" cx="17" cy="0" r="2.6" /></g>
      : pose === 'sit' ? <g><path className="leg" d="M2-6L18-6L20 2" /><path className="coat" d="M-8 0C-10-14-6-24 2-24s9 8 8 24Z" /><path className="bag" d="M-26 2v-16q7-6 13 0V2Z" /><circle className="face" cx="4" cy="-30" r="5.5" /><path className="hat" d="M-2-30c0-8 12-9 13-1l-1 1Z" /><path className="mug" d="M17-16h6v6h-6Z" /></g>
        : <g><path className="leg" d="M-3-14V0M4-14V0" /><path className="coat" d="M-8-12C-9-26-6-34 1-34s9 8 8 22Z" /><path className="bag" d="M-8-31c-6 0-8 4-8 15h8Z" /><circle className="face" cx="2" cy="-40" r="5.5" /><path className="hat" d="M-4-40c0-8 12-9 13-1l-1 1Z" /><path className="case" d="M13-13h15V0H13ZM17-13v-3h7v3" /></g>}
  </g>)

const BLOCKS: [number, number, number][] = [[-10, 86, 190], [84, 64, 150], [156, 96, 226], [262, 58, 168], [330, 82, 204], [420, 52, 140], [486, 98, 244], [592, 70, 176], [668, 90, 216], [768, 60, 152], [834, 88, 236], [930, 66, 182], [1002, 92, 210], [1100, 60, 160], [1164, 60, 220]]
function back(s: Stage) {
  if (s === 'desk') return <>{BLOCKS.map(([x, w, h], i) => <g key={i} className={i % 2 ? 'block b2' : 'block'}><rect x={x} y={H - h - 30} width={w} height={h + 40} />{Array.from({ length: Math.floor((h - 20) / 22) }, (_, r) => Array.from({ length: Math.floor((w - 12) / 15) }, (_, k) => <rect key={`${r}-${k}`} className={i === 10 && r === 2 && k === 3 ? 'lit' : 'pane'} x={x + 9 + k * 15} y={H - h - 18 + r * 22} width="8" height="12" />))}</g>)}</>
  if (s === 'sea') return <><circle className="sun" cx="910" cy="112" r="34" /><Peak x={140} y={262} w={360} h={128} snow={0.6} /><Peak x={390} y={262} w={300} h={86} snow={0.6} /><Peak x={1085} y={262} w={330} h={104} snow={0.6} /><g className="heli"><g transform="translate(690 74)"><path className="hull" d="M-26 2C-26-12-8-16 8-14c14 1 20 8 20 16 0 7-6 10-14 10h-22C-20 12-26 9-26 2Z" /><path className="glass" d="M9-10c10 1 14 6 14 12H9Z" /><path className="hull" d="M-24-3L-66-9v5l42 10ZM-70-18h6v14h-6Z" /><path className="line" d="M0-15v-7M-14 12v7M10 12v7M-22 19h42" /><path className="rotor" d="M-48-23H50" /></g></g></>
  if (s === 'road') return <><circle className="sun" cx="240" cy="96" r="30" /><g className="plume"><circle cx="812" cy="62" r="24" /><circle cx="842" cy="38" r="31" /><circle cx="884" cy="24" r="25" /><circle cx="792" cy="86" r="14" /></g><path className="rock" d="M520 290L746 104q14-9 30 0l14-3q14 0 22 8L1070 290Z" /><path className="shade" d="M790 101q14 0 22 8L1070 290H850L812 190l20-26Z" /><path className="snow" d="M746 104q14-9 30 0l14-3q14 0 22 8l74 54-22 3-14 22-20-16-16 30-22-28-18 24-16-32-22 12-12-14-24 2Z" /></>
  return <><circle className="sun" cx="835" cy="112" r="44" /><Peak x={160} y={330} w={470} h={214} /><Peak x={470} y={330} w={380} h={166} /><Peak x={1080} y={330} w={520} h={250} /><Peak x={800} y={336} w={330} h={122} /></>
}
function front(s: Stage) {
  if (s === 'desk') return <><path className="near" d="M0 318H1200V360H0Z" /><path className="line kerb" d="M0 326H1200" /><Walker x={930} y={318} k={1.15} /></>
  if (s === 'sea') return <><path className="far roll slow" d={hills(262, [[3, 3, 0], [7, 2, 1]])} /><g className="bob"><g transform="translate(905 262)"><path className="ship" d="M-120 0H112L88 44H-98Z" /><path className="ship-top" d="M-120 0H112l-4 8H-116Z" /><path className="cabin" d="M-84 0V-44H-26V0ZM-76-44V-62H-40V-44Z" /><path className="glass" d="M-74-36h12v12h-12ZM-54-36h12v12h-12ZM-68-57h20v8h-20Z" /><path className="line" d="M22 0V-86M22-80L84-4M22-80L-26-44" /><path className="flag" d="M22-86h24l-7 7 7 7H22Z" /></g><Walker x={962} y={262} k={0.9} /></g><path className="mid roll" d={hills(294, [[4, 5, 2], [9, 3, 0]])} /><path className="near roll fast" d={hills(324, [[5, 6, 1], [11, 3, 2]])} /></>
  if (s === 'road') return <><path className="far roll slow" d={hills(268, [[2, 16, 0.4], [5, 7, 2]])} /><path className="mid roll" d={hills(300, [[2, 12, 3.4], [3, 9, 1]])} /><path className="tar" d="M0 322H1200V350H0Z" /><path className="dash" d="M0 336H2400" /><Walker x={905} y={332} k={1.35} pose="ride" /><path className="near roll fast" d={hills(354, [[6, 4, 0], [13, 2, 1]])} /></>
  return <><path className="mid" d="M0 316L120 300 260 320 420 296 560 318 700 304 860 322 1010 290 1200 312V360H0Z" /><path className="near" d="M0 346L170 330 380 344 640 326 820 336 1010 322 1200 340V360H0Z" />
    <g transform="translate(1000 326)"><path className="tent" d="M-46 0L-12-40 30 0Z" /><path className="tent-in" d="M-12-40L-22 0H4Z" /></g><Walker x={905} y={334} k={1.1} pose="sit" />
    {/* The ghost cat. It does not ask for attention. */}<g className="cat" transform="translate(462 300)"><title>A snow leopard. Shh.</title><path d="M-30 0c0-10 8-14 20-14 10 0 16-2 20-6l1-6 5 4 5-2c5 3 6 8 3 11-3 4-6 5-6 13h-5l-1-7c-6 2-12 2-18 0l-3 7h-5l1-7c-4 1-6 4-6 7Z" /><path className="tail" d="M-28-6c-12-2-20 4-26-4s2-16 9-12" /></g></>
}

export function Scene({ stage, moving = false, small = false, children, sky }: { stage: Stage; moving?: boolean; small?: boolean; children: ReactNode; sky?: ReactNode }) {
  const box = { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': true } as const
  return <div className={`scene ${stage} ${moving ? 'moving' : ''} ${small ? 'small' : ''}`} key={stage}><svg {...box}>{back(stage)}</svg><div className="title">{children}</div><svg {...box} className="front">{front(stage)}</svg>{sky}</div>
}

/** A postcard picture for each destination. Packs people add get the open hills. */
export function Postcard({ id }: { id: string }) {
  const art = id === 'schengen' ? <><circle className="p-sun" cx="236" cy="38" r="15" /><path className="p-a" d="M0 96L58 34 96 74 150 22 214 88 252 56 300 96V160H0Z" /><path className="p-w" d="M150 22L128 43l12 2 9 11 10-12 12 2ZM58 34L44 49l9 2 6 8 8-9 8 1Z" /><path className="p-b" d="M0 104q80-20 150-2t150-6v64H0Z" /><path className="p-r" d="M96 118h34v20H96ZM140 112h22v26h-22ZM172 120h40v18h-40Z" /><path className="p-d" d="M92 118l21-14 21 14ZM138 112l13-34 13 34ZM168 120l24-15 24 15Z" /><path className="p-c" d="M0 138q150-8 300 0v22H0Z" /></>
    : id === 'uk-visitor' ? <><path className="p-c" d="M0 112H300V160H0Z" /><path className="p-w" d="M0 52L96 60l10 14 34 4 6 20 26 6 8 18H0Z" /><path className="p-b" d="M0 44q60-6 98 14l10 16-12-10L0 56Z" /><path className="p-w" d="M52 48l5-38h12l5 38Z" /><path className="p-r" d="M55 28h16l1.500 9H53.600ZM56 4h14v7H56Z" /><path className="p-l" d="M182 126h40M206 138h52M150 146h30" /><path className="p-d" d="M226 104l24 0-5 9h-15ZM237 78v24h-14ZM240 82v20h12Z" /></>
      : id === 'us-b1b2' ? <><circle className="p-sun" cx="216" cy="46" r="20" /><path className="p-r" d="M20 98V52h50v18h14v28ZM196 98V64h22V44h42v54Z" /><path className="p-d" d="M70 52v18h14v28H72ZM250 44h10v54h-12Z" /><path className="p-e" d="M0 98H300V160H0Z" /><path className="p-t" d="M143 98h14l58 62H85Z" /><path className="p-y" d="M149 100h2l2 14h-6ZM147 122h6l2 14h-10ZM144 144h12l3 16h-18Z" /></>
        : id === 'norvania' ? <><path className="p-a" d="M0 20L70 60 108 116H0ZM300 8L226 52 190 116H300Z" /><path className="p-b" d="M0 62L52 88 78 120H0ZM300 58L250 86 222 120H300Z" /><path className="p-c" d="M0 112H300V160H0Z" /><path className="p-l" d="M120 124h52M100 136h40M160 146h60" /><path className="p-r" d="M36 96h38v22H36Z" /><path className="p-d" d="M31 97L55 80 79 97Z" /><path className="p-w" d="M50 104h9v14h-9Z" /></>
          : <><circle className="p-sun" cx="220" cy="46" r="18" /><path className="p-a" d="M0 92q70-50 150-10t150-14v92H0Z" /><path className="p-b" d="M0 118q90-30 170-4t130-6v52H0Z" /></>
  return <svg className={`postcard ${id}`} viewBox="0 0 300 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{art}</svg>
}

/** Cut across, a clementine is a progress dial. Each segment that fills is a tenth of the way. */
export function Fruit({ done = 1, spin = false, size = 44 }: { done?: number; spin?: boolean; size?: number }) {
  const n = 10, on = done >= 1 ? n : Math.min(n - 1, Math.floor(done * n))
  return <svg className={`fruit ${spin ? 'spin' : ''}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><path className="leaf" d="M33 8C36 1 46-1 52 2 50 9 42 13 34 11Z" /><circle className="peel" cx="31" cy="35" r="27" /><circle className="pith" cx="31" cy="35" r="23.500" /><g className="wedges">{Array.from({ length: n }, (_, i) => <path key={i} className={i < on ? 'seg on' : 'seg'} transform={`rotate(${i * 36 + 18} 31 35)`} d="M31 32.200C29.600 28 26.400 21 25.700 17.600 25.200 14.600 28 13.400 31 13.400s5.800 1.200 5.300 4.200C35.600 21 32.400 28 31 32.200Z" />)}</g></svg>
}
/** Whole, she is who you talk to. */
export const Clementine = ({ mood = 'calm', size = 40 }: { mood?: 'calm' | 'busy' | 'ask' | 'happy'; size?: number }) => (
  <svg className={`who is-${mood}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><path className="leaf" d="M32 14C34 5 45 1 53 4 51 13 42 18 33 16Z" /><path className="stem" d="M32 17l-1-6" /><ellipse className="peel" cx="32" cy="38" rx="27" ry="24" /><path className="gloss" d="M14 32c2-7 7-11 13-12" />
    <g className="eyes">{mood === 'happy' ? <path className="line" d="M19 38q4-5 8 0M37 38q4-5 8 0" /> : <><circle cx={mood === 'busy' ? 25 : 23} cy="37" r="2.800" /><circle cx={mood === 'busy' ? 43 : 41} cy="37" r="2.800" /></>}</g><path className="line" d={mood === 'ask' ? 'M29 48a3 3 0 1 0 6 0a3 3 0 1 0-6 0' : mood === 'busy' ? 'M29 47h7' : 'M26 45q6 6 12 0'} /></svg>)

const STAMP: Record<string, [bg: string, art: ReactNode]> = {
  passport: ['#0f6b7a', <><rect x="22" y="14" width="36" height="50" rx="3" fill="#f6c35c" /><circle cx="40" cy="35" r="10" fill="none" stroke="#0f6b7a" strokeWidth="2" /><path d="M30 35h20M40 25q-8 10 0 20M40 25q8 10 0 20M31 54h18" fill="none" stroke="#0f6b7a" strokeWidth="2" /></>],
  photo: ['#f2a7a0', <><circle cx="40" cy="32" r="11" fill="#fff3e2" /><path d="M20 66c0-15 9-21 20-21s20 6 20 21Z" fill="#23404a" /><path d="M28 31c0-15 24-15 24 0Z" fill="#ee7b1c" /></>],
  insurance: ['#7fb2c4', <><path d="M14 40a26 24 0 0 1 52 0q-6-6-13 0-7-6-13 0-7-6-13 0-7-6-13 0Z" fill="#ee7b1c" /><path d="M40 16v42q0 7 7 6" fill="none" stroke="#23404a" strokeWidth="3" strokeLinecap="round" /></>],
  bank: ['#6f8f52', <><circle cx="33" cy="42" r="16" fill="#f6c35c" /><circle cx="33" cy="42" r="10.500" fill="none" stroke="#b97a14" strokeWidth="2" /><circle cx="51" cy="31" r="12" fill="#fbdc95" /><circle cx="51" cy="31" r="7.500" fill="none" stroke="#b97a14" strokeWidth="2" /></>],
  hotel: ['#2e3f66', <><path d="M57 15a9 9 0 1 0 8 14 11 11 0 0 1-8-14Z" fill="#f6c35c" /><path d="M14 34v32M14 58h52v8M66 58V50q0-6-6-6H32v14" fill="none" stroke="#fff3e2" strokeWidth="4" strokeLinejoin="round" /><circle cx="23" cy="49" r="5" fill="#ee7b1c" /></>],
  flight: ['#9fd0d8', <><path d="M12 48l12-3 12 3 16-22q6-7 12-7-1 7-6 12L44 48l5 16-6-1-9-12-9 5-3-4Z" fill="#fff" /><path d="M8 66q30-10 64 0" fill="none" stroke="#0f6b7a" strokeWidth="2" strokeDasharray="4 4" /></>],
  employment: ['#d9a24a', <><rect x="16" y="30" width="48" height="32" rx="4" fill="#6b3f22" /><path d="M32 30v-7h16v7M16 44h48" fill="none" stroke="#3c2212" strokeWidth="3" /><rect x="36" y="41" width="8" height="7" fill="#f6c35c" /></>],
}
/** Each document is a stamp. Missing ones are the empty square in the corner of the envelope. */
export function Stamp({ type, have }: { type: string; have: boolean }) {
  const [bg, art] = STAMP[type] ?? ['#c98f6a', <><rect x="16" y="24" width="48" height="34" rx="2" fill="#fff3e2" /><path d="M16 25l24 19 24-19" fill="none" stroke="#6b3f22" strokeWidth="3" /></>]
  return <svg className={`stamp ${have ? 'have' : ''}`} viewBox="0 0 80 80" aria-hidden="true"><rect className="paper" width="80" height="80" />{have ? <><rect x="6" y="6" width="68" height="68" fill={bg} />{art}<path className="mark" d="M44-4q10 6 0 12t0 12M54-4q10 6 0 12t0 12M64-4q10 6 0 12t0 12M74-4q10 6 0 12t0 12" transform="rotate(68 60 14)" /></> : <g className="ghost">{art}</g>}</svg>
}
export const Postmark = ({ date }: { date: string }) => <svg className="postmark" viewBox="0 0 170 120" role="img" aria-label={`Sent ${date}`}><circle cx="60" cy="60" r="50" /><circle cx="60" cy="60" r="35" /><path d="M108 38q12 8 24 0t24 0M110 52q12 8 24 0t24 0M110 66q12 8 24 0t24 0M108 80q12 8 24 0t24 0" /><path id="arc" d="M18 60a42 42 0 0 1 84 0" className="none" /><text className="small"><textPath href="#arc" startOffset="50%" textAnchor="middle">CLEMENTINE</textPath></text><text x="60" y="58" textAnchor="middle">SENT</text><text x="60" y="76" textAnchor="middle" className="date">{date}</text></svg>
