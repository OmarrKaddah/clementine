import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

/** Builds a different visa portal for every seed. Labels are real ones from official forms; everything around them is random. */
export const rng = (seed: number) => { let a = seed * 2654435761 >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const C = ['Egypt', 'France', 'Germany', 'India', 'Italy', 'Japan', 'Jordan', 'Morocco', 'Nigeria', 'Pakistan', 'Tunisia', 'United Kingdom', 'United States of America']
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
type Q = { k: string; type: 'text' | 'date' | 'country' | 'enum' | 'bool'; labels: string[]; options?: string[][]; truth: string; pick?: string[] }
type Sec = { heads: string[]; q: Q[]; decoy?: boolean }
export const FACTS: Record<string, string> = { 'identity.surname': 'Okafor', 'identity.givenNames': 'Amara Lucy', 'identity.dateOfBirth': '1991-02-07', 'identity.placeOfBirth': 'Enugu', 'identity.countryOfBirth': 'Nigeria', 'identity.sex': 'female', 'identity.maritalStatus': 'divorced', 'identity.nationality': 'Nigeria', 'identity.nationalId': '55501928374', 'passport.type': 'ordinary', 'passport.number': 'B04417725', 'passport.issueDate': '2023-11-04', 'passport.expiryDate': '2033-11-03', 'passport.issuingCountry': 'Nigeria', 'passport.issuedBy': 'Lagos Ikoyi', 'contact.addressLine': '22 Marina Road', 'contact.city': 'Lagos', 'contact.postalCode': '101241', 'contact.country': 'Nigeria', 'contact.email': 'amara@example.com', 'contact.phone': '+2348012345678', 'work.occupation': 'Pharmacist', 'work.employer': 'Marina Pharmacy Ltd', 'work.address': '9 Broad Street', 'work.phone': '+23412790000', 'trip.purpose': 'tourism', 'trip.entries': 'two', 'trip.arrival': '2027-03-12', 'trip.departure': '2027-03-26', 'trip.destination': 'Italy', 'stay.kind': 'hotel', 'stay.name': 'Hotel Aurora', 'stay.address': 'Via Roma 8', 'stay.city': 'Turin', 'stay.phone': '+390115550102', 'funding.payer': 'self', 'history.fingerprints': 'no' }
const t = (k: string, labels: string[]): Q => ({ k, type: 'text', labels, truth: FACTS[k] }), d = (k: string, labels: string[]): Q => ({ k, type: 'date', labels, truth: FACTS[k] }), c = (k: string, labels: string[]): Q => ({ k, type: 'country', labels, truth: FACTS[k] })
const e = (k: string, labels: string[], options: string[][], pick: string[]): Q => ({ k, type: 'enum', labels, options, truth: pick[0], pick })
const SECTIONS: Sec[] = [
  { heads: ['Personal details', "Applicant's personal data", 'About you', 'Particulars of applicant', 'Your details'], q: [
    t('identity.surname', ['Surname (Family name)', 'Family name', 'Last name', 'Surname', 'Family/last name']), t('identity.givenNames', ['First name(s) (Given name(s))', 'Given names', 'Given/first name', 'First and middle names', 'Forename(s)']), d('identity.dateOfBirth', ['Date of birth', 'Birth date', 'DOB']), t('identity.placeOfBirth', ['Place of birth', 'Town/city of birth', 'Birth Place', 'City of birth']), c('identity.countryOfBirth', ['Country of birth', 'Birth country']),
    e('identity.sex', ['Sex', 'Gender'], [['Male', 'Female', 'Other'], ['M', 'F', 'X'], ['Female', 'Male']], ['Female', 'F']), e('identity.maritalStatus', ['Civil status', 'Marital Status', 'Relationship status'], [['Single', 'Married', 'Separated', 'Divorced', 'Widow(er)'], ['Never married', 'Married', 'Divorced', 'Widowed', 'Other']], ['Divorced']), c('identity.nationality', ['Current nationality', 'Nationality/Citizenship', 'Country of nationality', 'Nationality']), t('identity.nationalId', ['National identity number, where applicable', 'National Identity No.', 'National Identification Number'])] },
  { heads: ['Passport information', 'Your passport', 'Travel document', 'Identification papers and travel documents'], q: [
    e('passport.type', ['Type of travel document', 'Passport Type'], [['Ordinary passport', 'Diplomatic passport', 'Service passport'], ['Regular', 'Official', 'Diplomatic']], ['Ordinary passport', 'Regular']), t('passport.number', ['Passport No.', 'Travel document number', 'Passport number', 'Number']), d('passport.issueDate', ['Date of issue', 'Issue date', 'Issuance Date']), d('passport.expiryDate', ['Valid until', 'Date Of Expiry', 'Expiration Date']), c('passport.issuingCountry', ['Issuing state', 'Country of issue', 'Country of Passport']), t('passport.issuedBy', ['Issued by', 'Issuing authority', 'Place of issue'])] },
  { heads: ['Home address', 'Contact information', 'Where you live', "Applicant's address"], q: [
    t('contact.addressLine', ['Home address', 'Address line 1', 'Residential address']), t('contact.city', ['Town/city', 'City']), t('contact.postalCode', ['Postal code', 'Postcode', 'ZIP code']), c('contact.country', ['Country', 'Country of residence']), t('contact.email', ['Email address', 'E-mail']), t('contact.phone', ['Mobile number', 'Telephone/mobile number', 'Cell Phone No.', 'Telephone number'])] },
  { heads: ['Employment details', 'Current employer or school', 'Work'], q: [t('work.occupation', ['Current occupation', 'Occupation', 'Job title']), t('work.employer', ['Name of employer', 'Employer', 'Employer or school']), t('work.address', ["Employer's address", 'Address']), t('work.phone', ['Telephone number', 'Work phone number'])] },
  { heads: ['Travel data', 'Details of visit', 'Your trip', 'Travel Information'], q: [
    e('trip.purpose', ['Purpose(s) of the journey', 'Purpose of visit', 'Main reason for your visit'], [['Tourism', 'Business', 'Visiting family or friends', 'Study'], ['Business', 'Holiday or tourism', 'Medical treatment']], ['Tourism', 'Holiday or tourism']), e('trip.entries', ['Number of entries requested', 'Number of entries'], [['Single entry', 'Two entries', 'Multiple entries'], ['1', '2', 'Multiple']], ['Two entries', '2']), d('trip.arrival', ['Intended date of arrival', 'Date you plan to arrive', 'Date of arrival']), d('trip.departure', ['Intended date of departure', 'Date you plan to leave', 'Date of departure']), c('trip.destination', ['Main travel destination(s)', 'Main destination'])] },
  { heads: ['Accommodation', 'Hotel details', 'Where you will stay'], q: [t('stay.name', ['Name of hotel', 'Hotel name', 'Name of accommodation']), t('stay.address', ['Hotel address', 'Address', 'Street address']), t('stay.city', ['City', 'Town/city']), t('stay.phone', ['Telephone number', 'Phone'])] },
  { heads: ['Costs', 'Travel and living costs', 'Money'], q: [e('funding.payer', ['Who is paying for your trip?', 'Costs covered by'], [['The applicant himself/herself', 'A sponsor'], ['Myself', 'Someone else']], ['The applicant himself/herself', 'Myself']), { k: 'history.fingerprints', type: 'bool', labels: ['Have your fingerprints been collected previously for the purpose of applying for a Schengen visa?'], truth: 'No' }] },
  { decoy: true, heads: ["Spouse's details", 'Parental authority (in case of minors)/legal guardian', 'Emergency contact', 'Personal data of the family member who is an EU citizen', 'Name and address of person assisting applicant', "Partner's passport details", 'Travelling companion'], q: [t('x1', ['Surname (Family name)', 'Family name', 'Name']), t('x2', ['Date of birth', 'Nationality', 'Passport No.', 'Number']), t('x3', ['Telephone number', 'Email address', 'Address'])] },
]
const UNKNOWN: Q[] = [{ k: 'u1', type: 'bool', labels: ['Have you ever been a member of an armed group?', 'Do you have any other valid passport?'], truth: 'No' }, { k: 'u2', type: 'text', labels: ['Religion', "Mother's birthplace", 'Highest level of education'], truth: 'Oracle answer' }]
export interface FuzzField { name: string; label: string; section: string; q: Q; decoy: boolean; page: number; accept: string[]; answer: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
export async function fuzzPortal(seed: number) {
  const r = rng(seed), pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)], chance = (p: number) => r() < p
  const secs = SECTIONS.filter((s) => (s.decoy ? chance(0.7) : chance(0.9))).map((s) => ({ ...s, head: pick(s.heads), q: s.q.filter(() => chance(0.88)) })).filter((s) => s.q.length)
  if (chance(0.4)) secs.push({ heads: [], head: pick(['Security questions', 'Background']), q: [pick(UNKNOWN)] })
  const nPages = 1 + Math.floor(r() * Math.min(5, secs.length)), pages: (typeof secs)[] = Array.from({ length: nPages }, () => []); secs.forEach((s, i) => pages[Math.floor((i / secs.length) * nPages)].push(s))
  const fields: FuzzField[] = [], layout = pick(['for', 'wrap', 'table', 'aria', 'sibling', 'float']), headTag = pick(['h2', 'h3', 'legend', 'div']), dateStyle = pick(['iso', 'dmy', 'dmy.', 'mdy', 'mon', 'split', 'splitText', 'masked']), choice = pick(['select', 'radio', 'combo', 'ariaradio', 'checkpair']), next = pick(['Next', 'Continue', 'Save and continue', 'Save & Next', 'Proceed', 'Next step']), send = pick(['Submit application', 'Submit', 'Confirm and send', 'Finish'])
  const spa = chance(0.35), shadow = !spa && chance(0.15), frame = !spa && !shadow && chance(0.12), rejectOnce = chance(0.25), lat = Math.floor(r() * 60), declare = chance(0.6), star = pick([' *', '* ', ' (required)', ''])
  let n = 0
  const star2 = (l: string, req: boolean) => (req ? (star === '* ' ? '* ' + l : l + star) : l)
  const row = (label: string, ctl: (id: string, aria: string) => string, req: boolean) => {
    const id = `c${++n}`, L = esc(star2(label, req)), attr = req ? ' required' : ''
    if (layout === 'for') return `<div class="row"><label for="${id}">${L}</label>${ctl(id, attr)}</div>`
    if (layout === 'wrap') return `<label class="row"><span>${L}</span> ${ctl(id, attr)}</label>`
    if (layout === 'table') return `<table class="row"><tr><td>${L}</td><td>${ctl(id, attr)}</td></tr></table>`
    if (layout === 'aria') return `<div class="row">${ctl(id, `${attr} aria-label="${L}"`)}</div>`
    if (layout === 'float') return `<div class="row"><div class="lab">${L}</div><div><div>${ctl(id, attr)}</div></div></div>`
    return `<div class="row"><b>${L}</b><br>${ctl(id, attr)}</div>`
  }
  const render = (q: Q, head: string, decoy: boolean, page: number) => {
    const label = pick(q.labels), name = `f${fields.length}`, req = !decoy
    const add = (accept: string[], answer: string) => fields.push({ name, label, section: head, q, decoy, page, accept: decoy ? [''] : accept, answer })
    if (q.type === 'text') { add([q.truth], q.truth); return row(label, (id, a) => `<input id="${id}" name="${name}"${a}>`, req) }
    if (q.type === 'date') {
      const [y, m, d2] = q.truth.split('-'), mon = M[+m - 1].slice(0, 3).toUpperCase()
      if (dateStyle === 'iso') { add([q.truth], q.truth); return row(label, (id, a) => `<input type="date" id="${id}" name="${name}"${a}>`, req) }
      if (dateStyle === 'split' || dateStyle === 'splitText') {
        add([`${+d2}|${+m}|${y}`], q.truth); const id = `c${++n}`, L = esc(star2(label, req)), a = req ? ' required' : ''
        const S = (nm: string, o: string[], v: string[]) => `<select name="${name}_${nm}"${a}><option value="">${nm}</option>${o.map((x, i) => `<option value="${v[i]}">${x}</option>`).join('')}</select>`, num = (p: number, q2: number) => Array.from({ length: Math.abs(q2 - p) + 1 }, (_, i) => String(p + Math.sign(q2 - p) * i))
        const inner = dateStyle === 'split' ? S('day', num(1, 31), num(1, 31)) + S('month', M, num(1, 12)) + S('year', num(2045, 1930), num(2045, 1930)) : ['day', 'month', 'year'].map((x) => `<input name="${name}_${x}" size="4" maxlength="${x === 'year' ? 4 : 2}" placeholder="${{ day: 'DD', month: 'MM', year: 'YYYY' }[x]}"${a}>`).join(' ')
        return `<div class="row"><span id="${id}">${L}</span><span>${inner}</span></div>`
      }
      const f: Record<string, [string, string]> = { dmy: ['DD/MM/YYYY', `${d2}/${m}/${y}`], 'dmy.': ['dd.mm.yyyy', `${d2}.${m}.${y}`], mdy: ['MM/DD/YYYY', `${m}/${d2}/${y}`], mon: ['DD-MMM-YYYY', `${d2}-${mon}-${y}`], masked: ['DD/MM/YYYY', `${d2}/${m}/${y}`] }, [hint, v] = f[dateStyle]; add([v], q.truth)
      const inLabel = chance(0.5); return row(inLabel ? `${label} (${hint})` : label, (id, a) => `<input id="${id}" name="${name}" ${inLabel ? '' : `placeholder="${hint}"`}${dateStyle === 'masked' ? ' data-mask' : ''}${a}>`, req)
    }
    const options = q.type === 'country' ? C : q.type === 'bool' ? ['Yes', 'No'] : pick(q.options!), right = q.type === 'enum' ? options.find((x) => q.pick!.includes(x))! : q.truth
    add([right], right); const style = q.type === 'country' && ['radio', 'ariaradio', 'checkpair'].includes(choice) ? pick(['select', 'combo', 'datalist']) : q.type === 'bool' && choice === 'combo' ? 'radio' : choice, L = esc(star2(label, req)), a = req ? ' required' : ''
    if (style === 'select') return row(label, (id, at) => `<select id="${id}" name="${name}"${at}><option value="">${pick(['', 'Please select', '---'])}</option>${options.map((x) => `<option>${esc(x)}</option>`).join('')}</select>`, req)
    if (style === 'datalist') return row(label, (id, at) => `<input id="${id}" name="${name}" list="${id}l"${at}><datalist id="${id}l">${options.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`, req)
    if (style === 'combo') { const id = `c${++n}`; return `<div class="row"><span id="${id}">${L}</span><div class="combo" role="combobox" tabindex="0" aria-labelledby="${id}" ${req ? 'aria-required="true"' : ''} data-o="${esc(JSON.stringify(options))}" data-n="${name}"></div><input type="hidden" name="${name}"></div>` }
    if (style === 'ariaradio') { const id = `c${++n}`; return `<div class="row"><span id="${id}">${L}</span><div role="radiogroup" aria-labelledby="${id}" ${req ? 'aria-required="true"' : ''} data-n="${name}">${options.map((x) => `<span role="radio" tabindex="0" aria-checked="false">${esc(x)}</span>`).join(' ')}</div><input type="hidden" name="${name}"></div>` }
    if (style === 'checkpair') return `<div class="row"><div>${L.replace(/[?:]?\s*(\*|\(required\))?$/, (z) => (/[?:]/.test(z) ? z : ':' + z))}</div><div class="cp">${options.map((x, i) => `<label><input type="checkbox" name="${name}" value="${esc(x)}"> ${esc(x)}</label>`).join(' ')}</div></div>`
    return `<fieldset class="row"><legend>${L}</legend>${options.map((x, i) => `<label><input type="radio" name="${name}" value="${esc(x)}"${a}> ${esc(x)}</label>`).join(' ')}</fieldset>`
  }
  const html = pages.map((ss, pi) => ss.map((s) => {
    const body = s.q.map((q) => render(q, s.head, !!s.decoy, pi)), late = body.length > 2 && chance(0.25) ? body.splice(-1) : [], H = headTag === 'legend' ? `<legend class="h">${esc(s.head)}</legend>` : headTag === 'div' ? `<div class="h">${esc(s.head)}</div>` : `<${headTag}>${esc(s.head)}</${headTag}>`
    return `<${headTag === 'legend' ? 'fieldset' : 'section'} class="s">${H}${body.join('')}${late.length ? `<template class="late">${late.join('')}</template>` : ''}</${headTag === 'legend' ? 'fieldset' : 'section'}>`
  }).join(''))
  const css = `<style>body{font:15px sans-serif;max-width:900px;margin:auto}.h,h2,h3{font-size:21px;font-weight:bold;margin:20px 0 8px}.row{margin:9px 0;display:block}.combo{border:1px solid #777;min-height:24px;width:260px}[role=listbox]{border:1px solid;max-height:160px;overflow:auto;width:260px}[role=radio]{border:1px solid #999;padding:3px 9px;cursor:pointer}[aria-checked=true]{background:#cde}input,select{font-size:14px}.err{color:#b00}</style>`
  const js = `<script>(()=>{const wire=R=>{R.querySelectorAll('.combo:not([data-w])').forEach(c=>{c.dataset.w=1;c.onclick=()=>{if(c.nextElementSibling.getAttribute('role')==='listbox')return;const l=document.createElement('div');l.setAttribute('role','listbox');JSON.parse(c.dataset.o).forEach(x=>{const o=document.createElement('div');o.setAttribute('role','option');o.textContent=x;o.onclick=()=>{c.textContent=x;R.querySelector('input[type=hidden][name='+c.dataset.n+']').value=x;l.remove();c.dispatchEvent(new Event('change',{bubbles:true}))};l.append(o)});setTimeout(()=>c.after(l),${lat})}});
R.querySelectorAll('[role=radiogroup]:not([data-w])').forEach(g=>{g.dataset.w=1;g.querySelectorAll('[role=radio]').forEach(o=>o.onclick=()=>{g.querySelectorAll('[role=radio]').forEach(z=>z.setAttribute('aria-checked',z===o));R.querySelector('input[type=hidden][name='+g.dataset.n+']').value=o.textContent})});
R.querySelectorAll('.cp:not([data-w])').forEach(g=>{g.dataset.w=1;const b=[...g.querySelectorAll('input')];b.forEach(x=>x.addEventListener('change',()=>{if(x.checked)b.forEach(y=>{if(y!==x)y.checked=false})}))});
R.querySelectorAll('[data-mask]').forEach(i=>i.addEventListener('input',e=>{const d=i.value.replace(/\\D/g,'').slice(0,8);i.value=[d.slice(0,2),d.slice(2,4),d.slice(4)].filter(Boolean).join('/')}));
R.querySelectorAll('.late').forEach(t=>{const s=t.parentElement;let done=0;s.addEventListener('change',()=>{if(done)return;done=1;setTimeout(()=>{t.replaceWith(t.content.cloneNode(true));wire(R)},${20 + lat})});s.addEventListener('click',e=>{if(e.target.getAttribute('role')==='radio')s.dispatchEvent(new Event('change'))})})};window.__wire=wire;wire(document)})()</script>`
  const store: Record<string, string> = {}; let submitted = 0; const rejected = new Set<number>()
  const btn = (i: number) => `<div>${i ? '<button type="button">Back</button> ' : ''}<button type="submit">${esc(i === pages.length - 1 ? send : next)}</button></div>`
  const decl = (i: number) => (declare && i === pages.length - 1 ? '<p><label><input type="checkbox" name="decl" required> I declare that the information given is true and complete.</label></p>' : '')
  const page = (i: number, err: string) => {
    const inner = `<form method="post" action="/p/${i}" ${chance(0.5) ? 'novalidate' : ''}>${err ? `<p class="err" role="alert">${err}</p>` : ''}${html[i]}${decl(i)}${btn(i)}</form>`
    if (frame) return `<!doctype html><title>Visa</title><h1>Visa application</h1><iframe src="/f/${i}" width="900" height="2400"></iframe>`
    return `<!doctype html><html lang="en"><title>Visa</title>${css}<h1>Visa application</h1>${shadow ? `<div id="hostx"></div><template id="tp">${css}${inner}</template>${js}<script>{const s=document.getElementById('hostx').attachShadow({mode:'open'});s.append(document.getElementById('tp').content.cloneNode(true));window.__wire(s)}</script>` : inner + js}</html>`
  }
  const spaPage = () => `<!doctype html><html lang="en"><title>Visa</title>${css}<h1>Visa application</h1><div id="app"></div>${js}<script>const P=${JSON.stringify(html.map((h, i) => `<form>${h}${decl(i)}${btn(i)}</form>`)).replace(/</g, '\\u003c')};let i=0;const A=document.getElementById('app');const show=()=>{A.innerHTML=P[i];window.__wire(A);A.querySelector('form').onsubmit=async e=>{e.preventDefault();const r=await fetch('/p/'+i,{method:'POST',body:new URLSearchParams(new FormData(e.target)),headers:{'x-spa':'1'}});const j=await r.json();if(j.done){A.innerHTML='<h2>Application submitted</h2><p>Reference number: FZ-'+j.ref+'</p>';return}i=j.next;setTimeout(show,${lat})}};setTimeout(show,${lat})</script></html>`
  const server = createServer(async (q, s) => {
    await new Promise((x) => setTimeout(x, lat / 2)); const u = new URL(q.url!, 'http://x'), m = u.pathname.match(/^\/([pf])\/(\d+)/)
    const send2 = (b: string) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(b) }
    if (q.method === 'POST' && m) {
      let b = ''; for await (const x of q) b += x
      const i = +m[2], body = new URLSearchParams(b); for (const [k, v] of body) store[k] = v
      const missing = fields.filter((f) => f.page === i && !f.decoy && !(store[f.name] || store[`${f.name}_day`]))
      const isSpa = q.headers['x-spa'], redo = missing.length > 0 || (rejectOnce && i === 0 && !rejected.has(0) && pages.length > 1 && false)
      if (redo) { rejected.add(i); if (isSpa) return void s.end(JSON.stringify({ next: i })); s.writeHead(303, { location: `/${frame ? 'f' : 'p'}/${i}?e=1` }); return void s.end() }
      const last = i === pages.length - 1; if (last) submitted++
      if (isSpa) return void s.end(JSON.stringify(last ? { done: 1, ref: 10000 + seed } : { next: i + 1 }))
      s.writeHead(303, { location: last ? '/done' : `/${frame ? 'f' : 'p'}/${i + 1}` }); return void s.end()
    }
    if (u.pathname === '/done') return send2(`<!doctype html><title>Visa</title><h1>Application submitted</h1><p>Reference number: FZ-${10000 + seed}</p>`)
    if (spa) return send2(spaPage())
    const i = m ? +m[2] : 0
    if (m?.[1] === 'f') return send2(`<!doctype html>${css}<form method="post" action="/p/${i}" target="_top" novalidate>${html[i]}${decl(i)}${btn(i)}</form>${js}`.replace('target="_top"', ''))
    return send2(page(i, u.searchParams.get('e') ? 'Some answers are missing.' : ''))
  })
  await new Promise<void>((x) => server.listen(0, '127.0.0.1', x))
  const got = (f: FuzzField) => (store[`${f.name}_day`] !== undefined ? `${+store[`${f.name}_day`]}|${+store[`${f.name}_month`]}|${store[`${f.name}_year`]}` : store[f.name] ?? '')
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, fields, store, got, submitted: () => submitted, traits: { layout, headTag, dateStyle, choice, spa, shadow, frame, pages: pages.length, next, send, declare }, close: () => { server.closeAllConnections(); server.close() } }
}
