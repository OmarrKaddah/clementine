const $ = (i) => document.getElementById(i), store = chrome.storage.local
let link = null, tab = null, last = []
const say = (m = '') => { $('error').textContent = m }
const api = async (path, body) => {
  let r; try { r = await fetch(link.address + '/companion/' + path, { method: body ? 'POST' : 'GET', headers: { 'x-clementine-companion': link.key, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }) } catch { throw new Error('Clementine is not running. Start it on this computer, then try again.') }
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j
}
const current = async () => { const forced = new URLSearchParams(location.search).get('tab'); tab = forced ? await chrome.tabs.get(+forced) : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]; let u; try { u = new URL(tab?.url ?? '') } catch { u = null } $('site').textContent = u && /^https?:$/.test(u.protocol) ? u.host : 'Open the form in this window.'; return u }
/** Runs one expression of the page reader in every frame of the tab that shares the form's address. */
const inPage = async (what, arg) => (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: async (w, a) => { const f = window.__clem, mine = a && a.where === location.href + '|' + (window === top); return !f ? null : w === 'open' ? (mine ? { labels: await f.openCombo(a.id, a.want) } : null) : w === 'pick' ? (mine ? { ok: await f.pickCombo(a.index) } : null) : w === 'observe' ? f.observe() : w === 'apply' ? f.apply(a[location.href + '|' + (window === top)] ?? []) : f.settle(60, 2500) }, args: [what, arg ?? null] })).filter((x) => x.result)
async function look() {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['inpage.js'] })
  const where = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => ({ key: location.href + '|' + (window === top), host: location.host }) }), main = where.find((w) => w.frameId === 0).result.host
  const seen = (await inPage('observe')).map((x) => ({ ...x, where: where.find((w) => w.frameId === x.frameId)?.result })).filter((x) => x.where?.host === main).sort((a, b) => a.frameId - b.frameId)
  const fields = seen.flatMap((x, i) => x.result.fields.map((f) => ({ ...f, id: f.id + i * 1e5 }))), cap = seen.findIndex((x) => x.result.signals.captchaField >= 0)
  return { seen, fields, captchaField: cap < 0 ? -1 : seen[cap].result.signals.captchaField + cap * 1e5, password: seen.some((x) => x.result.signals.password), payment: seen.some((x) => x.result.signals.payment) }
}
const type = async (page, acts) => {
  const by = {}; for (const a of acts) { const i = Math.floor(a.id / 1e5); (by[page.seen[i].where.key] ??= []).push({ id: a.id % 1e5, action: a.action }) }
  await inPage('apply', by); await inPage('settle')
}
async function choose(page, c) {
  const where = page.seen[Math.floor(c.id / 1e5)].where.key, labels = (await inPage('open', { where, id: c.id % 1e5, want: c.want }))[0]?.result.labels ?? []
  const { index } = await api(`${$('who').value}/pick`, { key: c.key, want: c.want, labels }); if (index < 0) return false
  await inPage('pick', { where, index }); return true
}
const list = (el, title, items) => { el.hidden = !items.length; el.replaceChildren(Object.assign(document.createElement('h2'), { textContent: title }), ...items) }
async function fill() {
  say(); $('status').textContent = 'Reading the page'; $('ask').hidden = true; const u = await current(); if (!u) throw new Error('Open the visa form first.')
  if (u.protocol === 'https:' && !(await chrome.permissions.request({ origins: [u.origin + '/*'] }))) throw new Error(`Clementine may only read ${u.host} if you allow it.`)
  const typed = new Map(), failed = []; let plan, guard = 0, looked = false
  for (let pass = 0; pass < 8; pass++) {
    const page = await look()
    if (page.password) throw new Error('This page asks for a password. Sign in yourself, then press the button again.')
    if (page.payment) throw new Error('This page takes a payment, so it is yours.')
    if (!page.fields.length) throw new Error('There is nothing to fill on this page.')
    plan = await api(`${$('who').value}/plan`, { url: u.href, fields: page.fields, captchaField: page.captchaField }); last = page.fields
    const fresh = plan.acts.filter((a) => typed.get(a.at)?.typed !== a.typed); const drops = plan.combos.filter((c) => !typed.has(c.at) && !failed.some((x) => x.at === c.at)); if (!fresh.length && !drops.length) { if (looked) break; looked = true; await new Promise((r) => setTimeout(r, 250)); continue }
    looked = false
    // One dropdown at a time: opening it can redraw the page.
    for (const c of drops.slice(0, 1)) if (await choose(page, c)) typed.set(c.at, { ...c, typed: c.want }); else failed.push(c)
    if (drops.length) { pass--; if (++guard > 60) break; continue }
    await type(page, fresh); fresh.forEach((a) => typed.set(a.at, a))
  }
  const now = await look(), missed = [...typed.values()].filter((a) => { const f = now.fields.find((x) => (x.label || x.group) && a.question.includes(x.label || x.group)); return f && !f.value && f.kind !== 'checkbox' })
  $('status').textContent = `${typed.size} ${typed.size === 1 ? 'answer' : 'answers'} filled. Check them, then press the page's own button.`
  if (failed.length) say(`Choose these yourself: ${failed.map((x) => x.question).join(', ')}.`)
  if (missed.length) say(`The page did not keep: ${missed.map((x) => x.question).join(', ')}. Type these yourself.`)
  list($('done'), 'Typed', [Object.assign(document.createElement('dl'), {})]); const dl = $('done').querySelector('dl'); for (const a of typed.values()) { const d = document.createElement('div'); d.append(Object.assign(document.createElement('dt'), { textContent: a.question }), Object.assign(document.createElement('dd'), { textContent: a.typed, title: a.from })); dl.append(d) } $('done').hidden = !typed.size
  const ul = document.createElement('ul'); plan.yours.forEach((y) => ul.append(Object.assign(document.createElement('li'), { textContent: y }))); list($('yours'), 'Yours to do', plan.yours.length ? [ul] : [])
  questions(plan.ask)
}
function questions(ask) {
  const f = $('ask'); f.hidden = !ask.length; f.replaceChildren(Object.assign(document.createElement('h2'), { textContent: 'The form also asks' }))
  for (const q of ask) {
    const l = document.createElement('label'); l.append(q.title); if (q.error) l.append(Object.assign(document.createElement('span'), { className: 'bad', textContent: q.error }))
    const i = document.createElement(q.options.length ? 'select' : 'input'); i.name = q.id; i.required = true; if (q.options.length) i.append(new Option('Choose one', ''), ...q.options.map((o) => new Option(o))); else i.type = q.input === 'date' ? 'date' : 'text'
    l.append(i); f.append(l)
  }
  f.append(Object.assign(document.createElement('button'), { className: 'primary', textContent: 'Fill these in' }))
  f.onsubmit = (e) => { e.preventDefault(); void run(async () => { const d = new FormData(f), r = await api(`${$('who').value}/answers`, { items: ask.map((q) => ({ field: last.find((x) => String(x.id) === q.id), key: q.key, value: d.get(q.id) })) }), bad = Object.values(r.errors ?? {}); if (bad.length) throw new Error(bad.join(' ')); await fill() }) }
}
const run = async (f) => { $('fill').disabled = true; say(); try { await f() } catch (e) { $('status').textContent = ''; say(/Cannot access|Missing host/.test(e.message) ? 'Chrome does not let extensions read this page.' : e.message) } $('fill').disabled = false }
async function open() {
  void owned(); link = (await store.get('link')).link ?? null; if (!link) { const p = await fetch(chrome.runtime.getURL('pair.json')).then((r) => r.json()).catch(() => null); if (p?.key) { link = p; await store.set({ link: p }) } } $('pair').hidden = !!link; $('main').hidden = !link; $('reset').hidden = !link; if (!link) return
  await run(async () => { const c = await api('list'), was = (await store.get('who')).who; $('who').replaceChildren(...c.map((x) => new Option(x.name ? `${x.title} (${x.name})` : x.title, x.id))); if (c.some((x) => x.id === was)) $('who').value = was; if (!c.length) say('Make an application in Clementine first.') }); await current()
}
$('pair').onsubmit = (e) => { e.preventDefault(); void run(async () => { const address = $('address').value.trim().replace(/\/$/, ''); if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(address)) throw new Error('The address looks like http://127.0.0.1:4747'); link = { key: $('key').value.trim(), address }; await api('list'); await store.set({ link }); await open() }) }
$('reset').onclick = async () => { await store.remove('link'); say(); await open() }
// Chrome asks once. Clementine still only touches tabs it opened itself.
const owned = async () => { const on = !!(await store.get('own')).own && (await chrome.permissions.contains({ origins: ['https://*/*'] })); $('own').textContent = on ? 'Stop using this Chrome' : 'Let it work here'; $('own').classList.toggle('primary', !on); $('ownnote').textContent = on ? 'On. Press "Fill the application" in Clementine and it opens here. Click the page at any time to take over.' : 'Let Clementine open the portal in this Chrome and work through every page. It only uses tabs it opened. You sign in, pay and approve.'; return on }
$('own').onclick = async () => { say(); const on = !!(await store.get('own')).own; if (on) await store.set({ own: false }); else if (await chrome.permissions.request({ origins: ['https://*/*'] })) await store.set({ own: true }); else say('Chrome needs your permission for this.'); await owned() }
$('who').onchange = () => store.set({ who: $('who').value }); $('fill').onclick = () => void run(fill)
chrome.tabs.onActivated.addListener(() => void current()); chrome.tabs.onUpdated.addListener((_i, c) => { if (c.status === 'complete') { $('done').hidden = $('yours').hidden = $('ask').hidden = true; $('status').textContent = ''; void current() } })
await open()
