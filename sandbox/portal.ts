import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { hotel } from './hotel.ts'

/**
 * The Norvania practice portal. Norvania does not exist. The portal copies the habits that make real ones hard:
 * split dates, odd date formats, custom dropdowns, shadow DOM, questions that appear late, look-alike fields about
 * other people, server-side rejections, a sign-in, a person check, and a declaration.
 */
export interface Sandbox { url: string; submissions: Record<string, string>[]; bookings: { date: string; time: string }[]; openSlots(): void; close(): Promise<void> }
const COUNTRIES = ['Austria', 'Egypt', 'France', 'Germany', 'India', 'Jordan', 'Morocco', 'Nigeria', 'Norvania', 'Pakistan', 'Tunisia', 'United Kingdom', 'United States of America', 'Utopia']
const opts = (xs: string[], first = 'Please select') => `<option value="">${first}</option>` + xs.map((x) => `<option>${x}</option>`).join('')
const range = (a: number, b: number) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => String(a < b ? a + i : a - i))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const f = (label: string, name: string, o: { req?: boolean; attrs?: string; type?: string } = {}) => `<div class="row"><label for="${name}">${label}${o.req === false ? '' : ' *'}</label><input id="${name}" name="${name}" type="${o.type ?? 'text'}" ${o.req === false ? '' : 'required'} ${o.attrs ?? ''}></div>`
const sel = (label: string, name: string, options: string, req = true) => `<div class="row"><label for="${name}">${label}${req ? ' *' : ''}</label><select id="${name}" name="${name}" ${req ? 'required' : ''}>${options}</select></div>`
const yn = (q: string, name: string) => `<fieldset class="q"><legend>${q} *</legend><label><input type="radio" name="${name}" value="yes" required> Yes</label> <label><input type="radio" name="${name}" value="no"> No</label></fieldset>`

const shell = (title: string, body: string, step = 0) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title} - Norvania Visa Service</title><style>
body{margin:0;font:15px/1.45 Verdana,Arial,sans-serif;color:#222;background:#e9e9e4}.practice{background:#fff3bf;border-bottom:1px solid #d9c36a;padding:6px 24px;font-size:13px}
header{background:#3a4a63;color:#fff;padding:14px 24px;font-size:19px;font-weight:bold}main{max-width:860px;margin:18px auto;background:#fff;border:1px solid #bbb;padding:20px 28px}
h1{font-size:21px;margin:0 0 14px;color:#3a4a63}h2{font-size:17px;border-bottom:2px solid #3a4a63;padding-bottom:3px;margin:22px 0 10px}.row{display:grid;grid-template-columns:300px 1fr;gap:10px;align-items:center;margin:8px 0}
input,select,textarea{font:14px Verdana;padding:5px;border:1px solid #888;box-sizing:border-box;max-width:320px;width:100%}input[type=radio],input[type=checkbox]{width:auto}.dob{display:flex;gap:6px}.dob select{width:auto}
.q{border:0;padding:0;margin:14px 0}.q legend{padding:0;margin-bottom:5px}.nav{margin-top:24px;display:flex;gap:10px}button{font:bold 14px Verdana;padding:8px 18px;background:#3a4a63;color:#fff;border:1px solid #222;cursor:pointer}button.alt{background:#eee;color:#222}
.error{color:#b00020;font-size:13px}.error-summary{border:2px solid #b00020;padding:10px;margin-bottom:14px;color:#b00020}.steps{font-size:13px;color:#555;margin-bottom:10px}[role=listbox]{border:1px solid #888;background:#fff;max-width:320px;max-height:190px;overflow:auto;position:absolute;z-index:3;width:320px}[role=option]{padding:5px 8px;cursor:pointer}[role=option]:hover{background:#dde4ef}.combo{border:1px solid #888;padding:6px;max-width:320px;cursor:pointer;min-height:18px;box-sizing:border-box}
.cal{border-collapse:collapse}.cal td{width:56px;height:44px;text-align:center;border:1px solid #ccc}.cal td.full{color:#aaa;background:#f3f3f3}.cal button{padding:6px 10px;background:#2b7a4b}.times button{margin:4px;background:#2b7a4b}
</style><div class="practice">Practice portal. Norvania is not a real country and nothing here is a real application.</div><header>Norvania Visa Service</header><main>${step ? `<div class="steps">Step ${step} of 7</div>` : ''}${body}</main></html>`

const form = (action: string, inner: string, button = 'Save and continue') => `<form method="post" action="${action}" novalidate>${inner}<div class="nav"><button type="button" class="alt" onclick="history.back()">Back</button><button type="submit">${button}</button></div></form>`

const PAGES: Record<string, (err: string, code: string) => string> = {
  '/personal': () => shell('Personal details', `<h1>Personal details</h1>` + form('/personal', `<h2>About you</h2>
    ${f('Surname (family name)', 'surname', { attrs: 'maxlength="60"' })}${f('Given name(s)', 'given')}
    <div class="row"><span>Date of birth *</span><span class="dob"><select name="dob_d" required>${opts(range(1, 31), 'Day')}</select><select name="dob_m" required>${opts(MONTHS, 'Month')}</select><select name="dob_y" required>${opts(range(2012, 1935), 'Year')}</select></span></div>
    ${f('City of birth', 'birthcity')}${sel('Country of birth', 'birthcountry', opts(COUNTRIES))}
    <fieldset class="q"><legend>Sex *</legend><label><input type="radio" name="sex" value="F" required> Female</label> <label><input type="radio" name="sex" value="M"> Male</label> <label><input type="radio" name="sex" value="X"> Other</label></fieldset>
    ${sel('Civil status', 'civil', opts(['Never married', 'Married', 'Registered partnership', 'Divorced', 'Widow(er)']))}
    <div id="spouse" hidden><h2>About your spouse</h2>${f('Surname', 'sp_surname', { req: false })}${f('Date of birth (DD/MM/YYYY)', 'sp_dob', { req: false })}</div>
    <div class="row"><span id="natl">Current nationality *</span><div><div class="combo" role="combobox" tabindex="0" aria-labelledby="natl" aria-required="true" aria-expanded="false" id="nat"></div><input type="hidden" name="nationality"></div></div>
    <h2>Parental authority or legal guardian (minors only)</h2>${f('Surname', 'g_surname', { req: false })}${f('Given name(s)', 'g_given', { req: false })}`) + `<script>
    document.querySelector('[name=civil]').onchange=e=>{document.getElementById('spouse').hidden=e.target.value!=='Married'};
    const c=document.getElementById('nat'),h=document.querySelector('[name=nationality]');c.onclick=()=>{if(document.querySelector('[role=listbox]'))return;const l=document.createElement('div');l.setAttribute('role','listbox');${JSON.stringify(COUNTRIES)}.forEach(x=>{const o=document.createElement('div');o.setAttribute('role','option');o.textContent=x;o.onclick=ev=>{ev.stopPropagation();c.textContent=x;h.value=x;l.remove()};l.append(o)});setTimeout(()=>c.after(l),40)}</script>`, 1),
  '/passport': () => shell('Passport', `<h1>Passport</h1>` + form('/passport', `<h2>Your passport</h2>${f('Number', 'ppno', { attrs: 'maxlength="9"' })}${f('Issue date (DD-MMM-YYYY)', 'ppissue')}${f('Valid until (DD-MMM-YYYY)', 'ppexpiry')}${f('Issuing authority', 'ppauth')}
    <h2>Residence permit for another country, if you hold one</h2>${f('Number', 'rpno', { req: false })}${f('Valid until', 'rpexpiry', { req: false })}`), 2),
  '/contact': (err) => shell('Contact and work', `<h1>Contact and work</h1>${err ? `<div class="error-summary" role="alert">There is a problem with 1 answer.</div>` : ''}` + form('/contact', `<h2>Home address</h2>${f('Address line 1', 'addr')}${f('Town/city', 'city')}
    <div class="row"><label for="zip">Postal code *</label><div><input id="zip" name="zip" required ${err ? 'aria-invalid="true" aria-describedby="ziperr"' : ''}>${err ? `<div class="error" id="ziperr">${err}</div>` : ''}</div></div>${sel('Country', 'country', opts(COUNTRIES))}
    <h2>How we contact you</h2>${f('Email', 'email', { type: 'email', attrs: 'autocomplete="email"' })}${f('Mobile number', 'phone', { type: 'tel' })}
    <h2>Work</h2>${sel('Current occupation', 'occ', opts(['Accountant', 'Architect', 'Civil servant', 'Engineer', 'Medical professional', 'Student', 'Teacher', 'Unemployed', 'Other']))}<div id="emp"></div>`) + `<script>
    document.querySelector('[name=occ]').onchange=e=>{const d=document.getElementById('emp');d.innerHTML='';if(e.target.value&&e.target.value!=='Unemployed')setTimeout(()=>{d.innerHTML=${JSON.stringify(f('Employer or school', 'employer') + f('Telephone number', 'emp_phone', { req: false }))}},90)}</script>`, 3),
  '/trip': () => shell('Your trip', `<h1>Your trip</h1><form method="post" action="/trip" id="tf"><norvania-trip></norvania-trip><div id="hid"></div><div class="nav"><button type="button" class="alt">Back</button><button type="submit">Save and continue</button></div></form><script>
    customElements.define('norvania-trip',class extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:'open'});s.innerHTML=\`<style>.row{display:grid;grid-template-columns:300px 1fr;gap:10px;margin:8px 0;align-items:center}input,select{font:14px Verdana;padding:5px;max-width:320px;width:100%;box-sizing:border-box}h2{font-size:17px;border-bottom:2px solid #3a4a63;margin:22px 0 10px}</style><h2>Travel plans</h2>${sel('Main purpose of the journey', 'purpose', opts(['Business', 'Holiday or tourism', 'Study', 'Visit to family or friends']))}${f('Intended date of arrival', 'arrive', { type: 'date' })}${f('Intended date of departure', 'leave', { type: 'date' })}${sel('Number of entries requested', 'entries', opts(['One', 'Two', 'Multiple']))}<h2>Where you will stay</h2>${f('Name of hotel or host', 'hotel')}${f('Address', 'hoteladdr')}${f('City', 'hotelcity')}\`}});
    document.getElementById('tf').onsubmit=()=>{const h=document.getElementById('hid');document.querySelector('norvania-trip').shadowRoot.querySelectorAll('input,select').forEach(e=>{const i=document.createElement('input');i.type='hidden';i.name=e.name;i.value=e.value;h.append(i)})}</script>`, 4),
  '/questions': () => shell('Background', `<h1>Background</h1>` + form('/questions', `<h2>Money</h2><fieldset class="q"><legend>Who is paying for your trip? *</legend><label><input type="radio" name="payer" value="self" required> I am paying myself</label> <label><input type="radio" name="payer" value="sponsor"> A sponsor</label></fieldset>
    <h2>Travel history</h2>${yn('Have you ever been refused a visa or entry to any country?', 'refused')}${yn('Have you visited Norvania in the last five years?', 'visited')}`), 5),
  '/documents': () => shell('Documents', `<h1>Documents</h1><form method="post" action="/documents" enctype="multipart/form-data"><h2>Upload your files</h2>${f('Photograph', 'photo', { type: 'file' })}${f('Passport data page', 'passport', { type: 'file' })}${f('Travel insurance certificate', 'insurance', { type: 'file' })}<div class="nav"><button type="button" class="alt">Back</button><button type="submit">Continue</button></div></form>`, 6),
  '/review': (err, code) => shell('Review', `<h1>Review and submit</h1>${err ? `<div class="error-summary" role="alert">${err}</div>` : ''}` + form('/review', `<h2>Declaration</h2><div class="q"><label><input type="checkbox" name="declare" value="yes" required> I declare that the information I have given is true and complete. *</label></div>
    <h2>Security check</h2><p>Characters: <svg width="150" height="40" style="background:#eef;vertical-align:middle"><text x="14" y="28" font-size="24" font-family="Georgia" transform="rotate(-3 70 20)" letter-spacing="6">${code}</text></svg></p>${f('Type the characters shown', 'captcha', { attrs: 'autocomplete="off"' })}`, 'Submit application'), 7),
}
const NEXT: Record<string, string> = { '/personal': '/passport', '/passport': '/contact', '/contact': '/trip', '/trip': '/questions', '/questions': '/documents', '/documents': '/review' }

export async function startSandbox(o: { port?: number; slotsOpen?: boolean; signIn?: boolean; captcha?: boolean; latencyMs?: number } = {}): Promise<Sandbox> {
  const sessions = new Map<string, { data: Record<string, string>; code: string; in: boolean; err: string }>()
  const submissions: Sandbox['submissions'] = [], bookings: Sandbox['bookings'] = []
  let open = o.slotsOpen ?? false
  const body = (req: IncomingMessage) => new Promise<Buffer>((r) => { const c: Buffer[] = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))) })
  const server = createServer(async (req, res) => {
    if (o.latencyMs) await new Promise((r) => setTimeout(r, o.latencyMs))
    const url = new URL(req.url!, 'http://x'), path = url.pathname
    if (path.startsWith('/stay') && hotel(url, req, res, req.method === 'POST' ? new URLSearchParams((await body(req)).toString()) : new URLSearchParams())) return
    let sid = req.headers.cookie?.match(/nv=(\w+)/)?.[1] ?? '', s = sessions.get(sid)
    if (!s) { sid = randomBytes(8).toString('hex'); s = { data: {}, code: process.env.PRACTICE_CODE ?? Array.from(randomBytes(5), (b) => 'ACDEFHKMNPRTWXY34679'[b % 20]).join(''), in: o.signIn === false, err: '' }; sessions.set(sid, s) }
    const html = (h: string, status = 200) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `nv=${sid}; Path=/; HttpOnly` }); res.end(h) }
    const go = (to: string) => { res.writeHead(303, { location: to, 'set-cookie': `nv=${sid}; Path=/; HttpOnly` }); res.end() }
    if (path === '/favicon.ico') { res.writeHead(204); return void res.end() }
    if (req.method === 'POST') {
      const raw = await body(req)
      if (path === '/documents') { for (const m of raw.toString('latin1').matchAll(/name="(\w+)"; filename="([^"]*)"/g)) s.data[m[1]] = m[2]; return go(['photo', 'passport', 'insurance'].every((k) => s!.data[k]) ? '/review' : '/documents') }
      const p = Object.fromEntries(new URLSearchParams(raw.toString()))
      if (path === '/signin') { if (p.email && p.password) { s.in = true; return go('/personal') } return go('/signin') }
      if (path === '/book') { bookings.push({ date: p.date, time: p.time }); return html(shell('Appointment', `<h1>Appointment confirmed</h1><p>${p.date} at ${p.time}, Norvania Visa Centre.</p><p>Booking reference: NVB-${randomBytes(3).toString('hex').toUpperCase()}</p>`)) }
      if (!s.in) return go('/signin')
      Object.assign(s.data, p); s.err = ''
      if (path === '/contact' && !/^\d{5}$/.test(p.zip)) { s.err = 'Postal code must be 5 digits'; return go('/contact') }
      if (path === '/review') {
        if (o.captcha !== false && p.captcha?.toUpperCase() !== s.code) { s.err = 'The characters did not match'; return go('/review') }
        if (p.declare !== 'yes') { s.err = 'You must accept the declaration'; return go('/review') }
        submissions.push({ ...s.data }); return go('/done')
      }
      return go(NEXT[path] ?? '/')
    }
    if (path === '/') return html(shell('Welcome', `<h1>Apply for a visitor visa</h1><p>You need your passport, travel dates and supporting documents. It takes most people 40 minutes.</p><form action="/signin"><button>Start application</button></form>`))
    if (path === '/signin') return s.in ? go('/personal') : html(shell('Sign in', `<h1>Sign in</h1><p>This is a practice portal. Any email and any made-up password will do.</p><form method="post" action="/signin">${f('Email', 'email', { type: 'email' })}${f('Password', 'password', { type: 'password' })}<div class="nav"><button>Sign in</button></div></form>`))
    if (path === '/done') return html(shell('Submitted', `<h1>Application submitted</h1><p>Your application has been received.</p><p>Application number: NV-${sid.slice(0, 8).toUpperCase()}</p><p><a href="/appointments">Appointments</a></p>`))
    if (path === '/appointments') return html(appointments(url, open))
    if (PAGES[path]) return s.in ? html(PAGES[path](s.err, s.code)) : go('/signin')
    html(shell('Not found', '<h1>Page not found</h1>'), 404)
  })
  await new Promise<void>((r) => server.listen(o.port ?? 0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, submissions, bookings, openSlots: () => { open = true }, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()) }) }
}

function appointments(url: URL, open: boolean): string {
  const now = new Date(), off = Math.min(5, Math.max(0, +(url.searchParams.get('m') ?? 0))), y = now.getUTCFullYear(), m = now.getUTCMonth() + off
  const first = new Date(Date.UTC(y, m, 1)), days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), pick = url.searchParams.get('d'), time = url.searchParams.get('t')
  let cells = '<tr>' + '<td></td>'.repeat((first.getUTCDay() + 6) % 7)
  for (let d = 1; d <= days; d++) {
    const dt = new Date(Date.UTC(y, m, d)), iso = dt.toISOString().slice(0, 10), wd = dt.getUTCDay(), free = open && dt > now && [2, 4].includes(wd) && d % 3 !== 0
    cells += free ? `<td><button type="button" onclick="location='/appointments?m=${off}&d=${iso}'" aria-label="${d} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}, available">${d}</button></td>` : `<td class="full">${d}</td>`
    if (wd === 0) cells += '</tr><tr>'
  }
  const head = `${MONTHS[first.getUTCMonth()]} ${first.getUTCFullYear()}`
  return shell('Appointments', `<h1>Book an appointment</h1>${open ? '' : '<p>No appointments are available right now.</p>'}<h2>${head}</h2><table class="cal">${cells}</tr></table><p>${off < 5 ? `<button type="button" class="alt" aria-label="Next month" onclick="location='/appointments?m=${off + 1}'">Next month</button>` : ''}</p>
  ${pick ? `<h2>Times on ${pick}</h2><div class="times">${['08:30', '10:15', '13:45'].map((t) => `<button type="button" onclick="location='/appointments?m=${off}&d=${pick}&t=${t}'">${t}</button>`).join('')}</div>` : ''}
  ${pick && time ? `<form method="post" action="/book"><input type="hidden" name="date" value="${pick}"><input type="hidden" name="time" value="${time}"><p>Selected: ${pick} at ${time}</p><button>Confirm appointment</button></form>` : ''}`)
}
