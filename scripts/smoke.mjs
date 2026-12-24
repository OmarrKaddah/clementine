/** Starts the download that was just built, with an empty home folder, and checks that it answers. */
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const name = readdirSync('release', { withFileTypes: true }).find((e) => e.isDirectory()).name, top = resolve('release', name, 'Clementine'), node = join(top, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node')
const p = spawn(node, [join(top, 'app/bin/clementine.js'), '--port', '4899', '--data', mkdtempSync(join(tmpdir(), 'clem-'))], { stdio: 'inherit', cwd: top })
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 1000)); const page = await fetch('http://127.0.0.1:4899').catch(() => null); if (!page?.ok) continue
  const cookie = page.headers.get('set-cookie').split(';')[0], s = await (await fetch('http://127.0.0.1:4899/api/state', { headers: { cookie } })).json(); p.kill()
  if (!s.packs?.length || !s.system?.version) throw new Error('It started but did not answer properly'); console.log(`${name}: version ${s.system.version} answers`); process.exit(0)
}
p.kill(); throw new Error('It did not start')
