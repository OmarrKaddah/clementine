/**
 * Makes the download: Clementine, its own copy of Node, and nothing to install.
 *   npm run release                                  for the computer it runs on
 *   npm run release -- --for win32-x64 --node node.exe   for another one, with that system's Node binary
 * The result is release/Clementine-SYSTEM.zip and its checksum.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const { version } = JSON.parse(readFileSync('package.json', 'utf8')), target = arg('--for', `${process.platform}-${process.arch}`), [os, cpu] = target.split('-'), node = arg('--node', process.execPath), win = os === 'win32'
const name = { win32: 'Windows', darwin: cpu === 'arm64' ? 'Mac-Apple' : 'Mac-Intel', linux: `Linux-${cpu}` }[os], out = 'release', top = join(out, name, 'Clementine'), app = join(top, 'app')
const run = (c, a, o = {}) => execFileSync(c, a, { stdio: 'inherit', shell: process.platform === 'win32' && c !== process.execPath, ...o })
const npm = existsSync(join(dirname(process.execPath), 'node_modules/npm')) ? join(dirname(process.execPath), 'node_modules/npm') : join(dirname(process.execPath), '../lib/node_modules/npm')

rmSync(join(out, name), { recursive: true, force: true }); rmSync('build', { recursive: true, force: true }); mkdirSync(app, { recursive: true })
run('npm', ['run', '-s', 'build:web']); run('npx', ['tsc', '-p', 'tsconfig.build.json'])
cpSync('build/app/src', join(app, 'src'), { recursive: true }); cpSync('build/app/sandbox', join(app, 'sandbox'), { recursive: true })
for (const f of ['src/infrastructure/inpage.js', 'src/infrastructure/engine.js', 'src/infrastructure/ocr-model', 'packs', 'dist', 'extension', 'bin', 'package.json', 'package-lock.json']) cpSync(f, join(app, f), { recursive: true })
for (const f of readdirSync('sandbox')) if (!f.endsWith('.ts')) cpSync(join('sandbox', f), join(app, 'sandbox', f), { recursive: true })
run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', `--os=${os}`, `--cpu=${cpu}`, ...(os === 'linux' ? ['--libc=glibc'] : [])], { cwd: app })
// Parts of packages that only their authors need.
const trim = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (/^(test|tests|__tests__|docs|example|examples|\.github)$/.test(e.name) && !p.includes('playwright')) rmSync(p, { recursive: true, force: true }); else trim(p) } else if (/\.(map|d\.[cm]?ts|md|markdown)$/i.test(e.name) && !/licen[cs]e|notice/i.test(e.name)) rmSync(p) } }
trim(join(app, 'node_modules'))
// Node, with npm beside it for fetching the free model's engine.
const rt = join(top, 'runtime'); mkdirSync(rt); cpSync(node, join(rt, win ? 'node.exe' : 'node')); cpSync(npm, join(rt, 'npm'), { recursive: true, dereference: true, filter: (f) => !/[\\/](docs|man|tap-snapshots)([\\/]|$)/.test(f.slice(npm.length)) }); if (!win) chmodSync(join(rt, 'node'), 0o755)
cpSync('LICENSE', join(top, 'LICENSE.txt')); cpSync('THIRD-PARTY.md', join(top, 'THIRD-PARTY.txt'))
const start = win ? 'Clementine.cmd' : os === 'darwin' ? 'Clementine.command' : 'clementine.sh'
writeFileSync(join(top, start), win ? '@echo off\r\nrem This small window is Clementine itself. Closing it stops Clementine.\r\ncd /d "%~dp0"\r\nif not exist runtime\\node.exe (\r\n  echo Take Clementine out of the zip first: right-click the zip and choose Extract all.\r\n  pause\r\n  exit /b 1\r\n)\r\nstart "Clementine" /min runtime\\node.exe app\\bin\\clementine.js --open\r\n' : `#!/bin/sh\n# This window is Clementine itself. Closing it stops Clementine.\ncd "$(dirname "$0")" || exit 1\nexec ./runtime/node app/bin/clementine.js --open "$@"\n`); if (!win) chmodSync(join(top, start), 0o755)
writeFileSync(join(top, 'START HERE.txt'), [`Clementine ${version}`, '', `1. Take this whole folder out of the zip and put it somewhere it can stay.`, `2. Double-click ${start}. Your browser opens with Clementine in it.`, '', win ? 'If Windows says it protected your PC, press "More info", then "Run anyway". It says that because this project does not pay for a signing certificate.' : os === 'darwin' ? 'If your Mac refuses to open it, go to System Settings, Privacy & Security, scroll down and press "Open Anyway". It says that because this project does not pay for an Apple certificate.' : 'If nothing opens, run it from a terminal and read what it prints.', '', 'Your data is kept in a folder called .clementine in your home folder, not here. To update, replace this folder with the new one.', ''].join(win ? '\r\n' : '\n'))
const long = (d, n = 0) => Math.max(n, ...readdirSync(d, { withFileTypes: true }).map((e) => (e.isDirectory() ? long(join(d, e.name)) : join(d, e.name).length))); const deep = long(top) - join(out, name).length
// The name stays the same from version to version, so a link to the latest one keeps working.
const zip = `Clementine-${name}.zip`; rmSync(join(out, zip), { force: true })
if (process.platform === 'win32') run('tar', ['-a', '-c', '-f', join('..', zip), 'Clementine'], { cwd: join(out, name) }); else run('zip', ['-qry', join('..', zip), 'Clementine'], { cwd: join(out, name) })
const sum = createHash('sha256').update(readFileSync(join(out, zip))).digest('hex'); writeFileSync(join(out, `${zip}.sha256`), `${sum}  ${zip}\n`)
console.log(`${zip} ${version}  ${(statSync(join(out, zip)).size / 1e6).toFixed(0)} MB, longest path ${deep}\n${sum}`)
