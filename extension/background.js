import { drive } from './driver.js'
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
chrome.alarms.create('drive', { periodInMinutes: 0.5 })
chrome.alarms.onAlarm.addListener(() => void pair().then(drive)); chrome.runtime.onStartup.addListener(() => void drive()); chrome.runtime.onInstalled.addListener(() => void drive())
chrome.storage.onChanged.addListener((c) => { if (c.link || c.own) void drive() }); chrome.runtime.onMessage.addListener(() => { void drive() })
// The app keeps its address and key in a file beside this one, so nobody copies them by hand.
async function pair() {
  const p = await fetch(chrome.runtime.getURL('pair.json')).then((r) => r.json()).catch(() => null); if (!p?.key || !/^http:\/\/127\.0\.0\.1:\d+$/.test(p.address)) return
  const { link } = await chrome.storage.local.get('link'); if (link?.key !== p.key || link?.address !== p.address) await chrome.storage.local.set({ link: { key: p.key, address: p.address } })
  // The app was updated and wrote newer files here: load them.
  const m = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then((r) => r.json()).catch(() => null); if (m && m.version !== chrome.runtime.getManifest().version) chrome.runtime.reload()
}
void pair().then(drive)
