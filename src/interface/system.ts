import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { release, totalmem } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { UserError, type Service } from '../application/service.ts'
import { Vault, WrongPassphrase } from '../infrastructure/vault.ts'

const pkg = (() => { for (const up of ['../../package.json', '../../../package.json']) { const f = fileURLToPath(new URL(up, import.meta.url)); if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')) as { version: string; repository?: { url?: string } } } return { version: '0.0.0' } })() as { version: string; repository?: { url?: string } }
export const VERSION = pkg.version
/** `owner/name` on GitHub, or empty while the project has no public home. */
export const REPO = pkg.repository?.url?.match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(\.git)?$/)?.[1] ?? ''
export const newer = (a: string, b: string) => { const n = (v: string) => v.replace(/^v/, '').split('-')[0].split('.').map(Number), x = n(a), y = n(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }

/** The parts that touch the computer around the app: the Chrome add-on's folder, a desktop icon, updates, quitting. */
export class System {
  private url = ''
  private update: { version: string; url: string } | null = null
  private errors: string[] = []
  constructor(private o: { root: string; dir: string; repo: string; version: string; key: () => string; daily: () => boolean; quit: () => void; github?: string }) {
    const say = console.error; console.error = (...a: unknown[]) => { this.errors.push(`${new Date().toISOString().slice(11, 19)} ${a.map((x) => (x instanceof Error ? (x.stack ?? x.message).split('\n').slice(0, 4).join(' | ') : String(x))).join(' ').slice(0, 600)}`); this.errors = this.errors.slice(-30); say(...a) }
    setInterval(() => void this.look(false), 864e5).unref()
  }
  private get addOn() { return join(this.o.dir, 'chrome-add-on') }
  at(url: string) { this.url = url; this.pair() }
  /** A copy of the add-on in one lasting place, with its key inside, so nobody has to copy a key by hand and updates reach it. */
  pair() {
    const from = join(this.o.root, 'extension'); if (!existsSync(join(from, 'inpage.js'))) return
    mkdirSync(this.addOn, { recursive: true, mode: 0o700 }); cpSync(from, this.addOn, { recursive: true, filter: (f) => !/sync\.js$/.test(f) })
    writeFileSync(join(this.addOn, 'pair.json'), JSON.stringify({ address: this.url, key: this.o.key() }), { mode: 0o600 })
  }
  view() { return { version: this.o.version, repo: this.o.repo, addOn: this.addOn, update: this.update, windows: process.platform === 'win32', dir: this.o.dir } }
  openAddOn() { const [c, ...a] = process.platform === 'win32' ? ['explorer.exe', this.addOn] : process.platform === 'darwin' ? ['open', this.addOn] : ['xdg-open', this.addOn]; spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); return {} }
  /** Windows only: an icon on the desktop that starts this copy. */
  async shortcut() {
    if (process.platform !== 'win32') throw new UserError('This makes a desktop icon on Windows only')
    const top = join(this.o.root, '..'), start = [join(top, 'Clementine.cmd'), join(this.o.root, 'start.bat')].find(existsSync); if (!start) throw new UserError('The file that starts Clementine was not found')
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`, icon = join(this.o.root, 'extension', 'clementine.ico')
    const script = `$d=[Environment]::GetFolderPath('Desktop');$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Clementine.lnk'));$s.TargetPath=${q(start)};$s.WorkingDirectory=${q(join(start, '..'))};$s.WindowStyle=7;${existsSync(icon) ? `$s.IconLocation=${q(icon)};` : ''}$s.Save()`
    const code = await new Promise((r) => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore', windowsHide: true }).on('error', () => r(1)).on('exit', r)); if (code) throw new UserError('Windows did not allow the icon'); return {}
  }
  /** Asks GitHub for the latest version. Sends nothing about the person or the file. */
  async look(asked: boolean) {
    if (!this.o.repo) { if (asked) throw new UserError('This copy has no update address yet'); return {} }
    if (!asked && !this.o.daily()) return {}
    try {
      const r = await fetch(`${this.o.github ?? 'https://api.github.com'}/repos/${this.o.repo}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'clementine' }, signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as { tag_name: string; html_url: string }; this.update = newer(j.tag_name, this.o.version) && j.html_url.startsWith(`https://github.com/${this.o.repo}/`) ? { version: j.tag_name.replace(/^v/, ''), url: j.html_url } : null
    } catch (e) { if (asked) throw new UserError('GitHub could not be reached. Try again later.'); void e }
    return { update: this.update }
  }
  quit() { setTimeout(this.o.quit, 300); return {} }
  report(s: Service) {
    const m = s.settings().model, l = s.local.view(), run = s.list().map((c) => s.runOf(c.id)).filter(Boolean).at(0)
    return [`Clementine ${this.o.version}`, `System: ${process.platform} ${release()} ${process.arch}, Node ${process.versions.node}, ${Math.round(totalmem() / 2 ** 30)} GB memory`, `Model: ${m ? `${m.preset}, ${m.model}` : 'none'}`, `Free model: ${l.phase}${l.on ? ` on the ${l.on}` : ''}${l.error ? `, ${l.error}` : ''}`, `Chrome add-on: ${s.chrome.live ? 'connected' : 'not connected'}`, run ? `Last run: ${run.state} on ${(() => { try { return new URL(run.at ?? run.url).host } catch { return '?' } })()}, ${run.stats.fields} answers, ${run.stats.pages} pages. ${run.error ?? run.now}` : 'No run yet', '', 'Recent errors:', ...(this.errors.length ? this.errors : ['none'])].join('\n')
  }
}

/** The address of a copy that is already running with this folder. */
export async function running(dir: string): Promise<string | null> {
  try { const { url, token } = JSON.parse(readFileSync(join(dir, 'server.json'), 'utf8')); const r = await fetch(`${url}/api/gates`, { headers: { 'x-clementine-token': token }, signal: AbortSignal.timeout(1500) }); return r.ok ? url : null } catch { return null }
}

/** The unlock page of a copy that is waiting for its passphrase. */
export async function asking(port: number): Promise<string | null> { const u = `http://127.0.0.1:${port}`; try { return (await fetch(u, { signal: AbortSignal.timeout(1000) })).headers.get('x-locked') ? u : null } catch { return null } }

/** A page that asks for the passphrase and nothing else. The app starts once it opens the file. */
export function askPassphrase(dir: string, port: number, ready: (url: string) => void): Promise<string> {
  const page = (bad: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Clementine</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:light-dark(#e4eef0,#0f1f25);color:light-dark(#16282d,#eaf3f4);font:18px/1.5 system-ui,sans-serif}form{display:grid;gap:14px;width:min(360px,88vw)}h1{font-size:34px;line-height:1.05;margin:0}p{margin:0}input,button{font:inherit;padding:11px 13px;border-radius:8px;border:1px solid #6d8288;width:100%;box-sizing:border-box}button{background:#f07d1a;color:#2a1300;border:0;font-weight:650;cursor:pointer}.bad{color:light-dark(#a5260c,#ff9d85)}</style><form method="post"><h1>Your file is locked</h1><label>Passphrase<input name="p" type="password" autofocus required autocomplete="current-password"></label>${bad ? `<p class="bad" role="alert">${bad}</p>` : ''}<button>Unlock</button></form>`
  const opened = '<!doctype html><meta charset="utf-8"><title>Clementine</title><style>:root{color-scheme:light dark}body{font:18px system-ui;padding:20vh 10vw}</style>Opening your file<script>const go=()=>fetch("/",{cache:"no-store"}).then(r=>r.headers.get("x-locked")?setTimeout(go,400):location.replace("/")).catch(()=>setTimeout(go,400));setTimeout(go,900)</script>'
  return new Promise((done, fail) => {
    const srv = createServer(async (q, r) => {
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(q.headers.host ?? '') || (q.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(q.headers.origin))) { r.writeHead(403); return void r.end() }
      const send = (h: string) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-locked': '1', 'x-frame-options': 'DENY', connection: 'close' }); r.end(h) }
      if (q.method !== 'POST') return send(page(''))
      let b = ''; for await (const c of q) if ((b += c).length > 4000) return void r.destroy()
      const p = new URLSearchParams(b).get('p') ?? ''
      try { new Vault(dir, p || ' ') } catch (e) { return send(page(e instanceof WrongPassphrase ? e.message : 'The file could not be opened.')) }
      send(opened); r.on('finish', () => { srv.close(() => done(p)); srv.closeAllConnections() })
    })
    srv.once('error', fail); srv.listen(port, '127.0.0.1', () => ready(`http://127.0.0.1:${(srv.address() as { port: number }).port}`))
  })
}
