import { spawn } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Service } from '../application/service.ts'
import { BrowserHost } from '../infrastructure/browser.ts'
import { closeOcr } from '../infrastructure/documents.ts'
import { Vault, locked } from '../infrastructure/vault.ts'
import { serve } from './http.ts'
import { REPO, System, VERSION, asking, askPassphrase, running } from './system.ts'

const args = process.argv.slice(2), root = fileURLToPath(new URL('../..', import.meta.url))
if (args.includes('--version')) { console.log(VERSION); process.exit(0) }
if (args.includes('--help')) { console.log('clementine [--demo] [--port 4747] [--data DIR] [--show-browser] [--open] [--version]\n\n  --demo          start with a made-up traveller and the Norvania practice portal\n  --show-browser  open a real browser window as well as the live view\n  --open          open Clementine in your browser once it is ready'); process.exit(0) }
const opt = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d }
const demo = args.includes('--demo'); let cameFromLock = false
const dir = opt('--data', process.env.CLEMENTINE_DATA ?? join(homedir(), demo ? '.clementine-demo' : '.clementine'))
try {
  // Already open? Then show that one instead of failing on a busy port.
  const port = +opt('--port', '4747'), show = (url: string) => { if (!args.includes('--open')) return; const [cmd, ...a] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]; spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref() }
  const other = (await running(dir)) ?? (locked(join(dir, 'vault')) ? await asking(port) : null); if (other) { console.log(`Clementine is already running at ${other}`); show(other); process.exit(0) }
  if (locked(join(dir, 'vault')) && !process.env.CLEMENTINE_PASSPHRASE) process.env.CLEMENTINE_PASSPHRASE = (cameFromLock = true, await askPassphrase(join(dir, 'vault'), port, (u) => { console.log(`\n  Your file is locked. Unlock it at ${u}\n`); show(u) }))
  const passphrase = process.env.CLEMENTINE_PASSPHRASE; delete process.env.CLEMENTINE_PASSPHRASE
  const { startSandbox } = await import('../../sandbox/portal.ts'), box = await startSandbox({ port: 0 })
  setTimeout(() => box.openSlots(), 45_000).unref()
  const service = new Service(new Vault(join(dir, 'vault'), passphrase), new BrowserHost(join(dir, 'browser'), !args.includes('--show-browser')), join(root, 'packs'), { sandboxUrl: box.url })
  const system = new System({ root, dir, repo: REPO, version: VERSION, key: () => service.companionKey(), daily: () => service.settings().updates !== false && !demo, quit: () => void bye() })
  const begin = (port: number) => serve({
    service, system, port, webDir: join(root, 'dist'),
    demo: async () => {
      const { demoDocuments, persona } = await import('../../sandbox/documents.ts')
      const c = service.create('norvania', 'Mara, Norvania')
      for (const d of await demoDocuments()) await service.addDocument(c.id, d.name, d.mime, d.data)
      service.setFacts(c.id, persona().answers); return service.view(service.get(c.id))
    },
  })
  // Something else has the usual port: take any free one, unless a port was asked for.
  const web = await begin(port).catch((e) => { if (e.code === 'EADDRINUSE' && !args.includes('--port')) return begin(0); throw e })
  system.at(web.url); void system.look(false)
  writeFileSync(join(dir, 'server.json'), JSON.stringify({ url: web.url, token: web.token }), { mode: 0o600 })
  console.log(`\n  Clementine is running at ${web.url}\n  Your data is in ${dir}\n  Press Ctrl+C to stop.\n`)
  if (!cameFromLock) show(web.url)
  async function bye() { rmSync(join(dir, 'server.json'), { force: true }); await service.close(); await closeOcr(); await web.close(); process.exit(0) }
  process.on('SIGINT', bye); process.on('SIGHUP', bye); process.on('SIGTERM', bye)
} catch (e) {
  const m = (e as Error & { code?: string })
  console.error(m.code === 'EADDRINUSE' ? 'That port is in use. Clementine may already be running, or choose another with --port.' : m.message); process.exit(1)
}
