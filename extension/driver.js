// Works through one application in a tab of this Chrome. It asks Clementine on this computer what to do next.
// It only touches tabs it opened, and only calls the page reader's own functions by name.
const PAGE = new Set(['observe', 'apply', 'settle', 'survey', 'at', 'notice', 'english', 'declineCookies', 'openCombo', 'pickCombo', 'escape', 'putFile', 'print', 'pressButton', 'pressItem', 'pressOffer', 'offers', 'scrollDown', 'words', 'slots'])
const mine = async () => new Set((await chrome.storage.session.get('tabs')).tabs ?? [])
const keep = async (s) => chrome.storage.session.set({ tabs: [...s] })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function loaded(id) { for (let i = 0; i < 160; i++) { const t = await chrome.tabs.get(id); if (t.status === 'complete' && !t.pendingUrl) return t; await wait(150) } return chrome.tabs.get(id) }
async function page(tab, { fn, args, frame }) {
  if (!PAGE.has(fn)) throw new Error('Unknown page function')
  const target = frame === undefined ? { tabId: tab, allFrames: true } : { tabId: tab, frameIds: [frame] }
  await loaded(tab); await chrome.scripting.executeScript({ target, files: ['inpage.js'] })
  const r = await chrome.scripting.executeScript({ target, args: [fn, args], func: async (f, a) => { const c = window.__clem; if (!c || !c[f]) return null; const value = await c[f](...a); return { url: location.href, value: value === undefined ? null : value, touched: c.touched() } } })
  const frames = r.filter((x) => x.result).map((x) => ({ frame: x.frameId, url: x.result.url, value: x.result.value }))
  return { url: (await chrome.tabs.get(tab)).url, touched: r.some((x) => x.result?.touched), frames }
}
async function act({ tab, order: o }) {
  if (o.op === 'open') { const t = await chrome.tabs.create({ url: o.url, active: true }), m = await mine(); m.add(t.id); await keep(m); await loaded(t.id); return t.id }
  const m = await mine(); if (!m.has(tab)) throw new Error('No tab: Clementine did not open this one'); await chrome.tabs.get(tab)
  if (o.op === 'goto') { await chrome.tabs.update(tab, { url: o.url }); await wait(200); await loaded(tab); return true }
  if (o.op === 'back') { await chrome.tabs.goBack(tab).catch(() => {}); await wait(300); await loaded(tab); return true }
  if (o.op === 'show') { const t = await chrome.tabs.update(tab, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); return true }
  if (o.op === 'done') { m.delete(tab); await keep(m); return true }
  return page(tab, o)
}
let busy = false
export async function drive() {
  if (busy) return; busy = true
  try {
    let replies = []
    for (;;) {
      const { link, own } = await chrome.storage.local.get(['link', 'own']); if (!link || !own) return
      if (!(await chrome.permissions.contains({ origins: ['https://*/*'] }))) return
      const r = await fetch(link.address + '/companion/work', { method: 'POST', headers: { 'x-clementine-companion': link.key, 'content-type': 'application/json' }, body: JSON.stringify({ replies }) }); if (!r.ok) return
      const job = await r.json(); replies = []
      if (job?.order) try { replies = [{ id: job.id, ok: true, value: await act(job) }] } catch (e) { replies = [{ id: job.id, ok: false, error: String(e?.message ?? e) }] }
    }
  } catch { /* Clementine is not running. The alarm tries again. */ } finally { busy = false }
}
