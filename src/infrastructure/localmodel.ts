import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OpenAiCompatible, type Llm, type ModelConfig } from './llm.ts'

export interface Offer { id: string; name: string; about: string; url: string; bytes: number; sha256: string; /** Memory the whole computer should have, in GB. */ memory: number }
/** Open models with open licences (Apache 2.0). The checksum is part of Clementine, so a swapped file is refused. */
export const OFFERS: Offer[] = [
  { id: 'qwen3.5-4b', name: 'Qwen 3.5, 4B', about: 'Right for most laptops.', url: 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf', bytes: 2740937888, sha256: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4', memory: 8 },
  { id: 'qwen3.5-9b', name: 'Qwen 3.5, 9B', about: 'Reads better, answers more slowly.', url: 'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/main/Qwen3.5-9B-Q4_K_M.gguf', bytes: 5680522464, sha256: '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8', memory: 16 },
]
const ENGINE = '3.22.5', FROZEN = '2026-12-24', ENGINE_BYTES = 400e6
const PARTS: Record<string, string[]> = { 'win32-x64': ['win-x64', 'win-x64-vulkan'], 'win32-arm64': ['win-arm64'], 'darwin-arm64': ['mac-arm64-metal'], 'darwin-x64': ['mac-x64'], 'linux-x64': ['linux-x64', 'linux-x64-vulkan'], 'linux-arm64': ['linux-arm64'] }

export type Phase = 'none' | 'engine' | 'download' | 'checking' | 'starting' | 'ready' | 'resting' | 'failed'
export interface LocalState { phase: Phase; model: string | null; got: number; total: number; error?: string; /** What it runs on: a graphics card or the processor. */ on?: string }
export interface LocalView extends LocalState { offers: (Offer & { fits: boolean; have: boolean })[]; memory: number; free: number; possible: boolean }

/** The free model that runs on this computer: gets the engine, gets the model, checks it, keeps it running. */
export class LocalModel {
  private now: LocalState
  private child: ChildProcess | null = null
  private link: Promise<Llm> | null = null
  private stop: AbortController | null = null
  private told = 0
  constructor(readonly dir: string, private changed: () => void = () => {}, private opts: { offers?: Offer[]; engine?: string } = {}) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const id = this.kept(); this.now = { phase: id ? 'resting' : 'none', model: id, got: 0, total: 0 }
  }
  private get offers() { return this.opts.offers ?? OFFERS }
  private get home() { return this.opts.engine ?? process.env.CLEMENTINE_ENGINE ?? join(this.dir, `engine-${ENGINE}`) }
  private file = (o: Offer) => join(this.dir, `${o.id}.gguf`)
  private kept() { try { const id = readFileSync(join(this.dir, 'chosen'), 'utf8').trim(), o = this.offers.find((x) => x.id === id); return o && existsSync(this.file(o)) ? id : null } catch { return null } }
  private set(p: Partial<LocalState>) { this.now = { ...this.now, ...p }; const t = Date.now(); if (p.phase || t - this.told > 400) { this.told = t; this.changed() } }
  private get free() { try { const s = statfsSync(this.dir); return s.bavail * s.bsize } catch { return 0 } }
  view(): LocalView {
    const memory = Math.round(totalmem() / 2 ** 30)
    return { ...this.now, memory, free: this.free, possible: `${process.platform}-${process.arch}` in PARTS, offers: this.offers.map((o) => ({ ...o, fits: memory >= o.memory - 1, have: existsSync(this.file(o)) })) }
  }

  /** Runs in the background. Progress arrives through `changed`. */
  async install(id: string): Promise<void> {
    const o = this.offers.find((x) => x.id === id); if (!o) throw new Error('No such model')
    if (this.stop) throw new Error('A download is already running')
    const parts = PARTS[`${process.platform}-${process.arch}`]; if (!parts) throw new Error('The free model does not run on this kind of computer yet')
    const part = this.file(o) + '.part', have = existsSync(this.file(o)) ? o.bytes : existsSync(part) ? statSync(part).size : 0, ready = existsSync(join(this.home, 'node_modules/node-llama-cpp/package.json'))
    const need = o.bytes - have + (ready ? 0 : ENGINE_BYTES) + 1e9; if (this.free < need) throw new Error(`Not enough room on this disk. It needs ${(need / 1e9).toFixed(1)} GB free and has ${(this.free / 1e9).toFixed(1)} GB.`)
    const stop = (this.stop = new AbortController()); this.rest()
    try {
      this.set({ phase: 'engine', model: id, got: have, total: o.bytes, error: undefined })
      if (!ready) await this.getEngine(parts, stop.signal)
      if (!existsSync(this.file(o))) { this.set({ phase: 'download' }); await this.getModel(o, part, stop.signal); this.set({ phase: 'checking' }); await this.check(o, part, stop.signal); renameSync(part, this.file(o)) }
      writeFileSync(join(this.dir, 'chosen'), id); this.stop = null; await this.llm()
    } catch (e) { if (stop.signal.aborted) this.set({ phase: this.kept() ? 'resting' : 'none', model: this.kept(), error: undefined }); else { this.set({ phase: 'failed', error: (e as Error).message }); throw e } } finally { this.stop = null }
  }
  cancel() { this.stop?.abort() }
  private async getEngine(parts: string[], signal: AbortSignal) {
    const tmp = this.home + '.new'; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); writeFileSync(join(tmp, 'package.json'), '{"private":true}')
    const p = spawn(process.execPath, [npmCli(), 'install', '--prefix', tmp, '--ignore-scripts', '--omit=optional', '--no-audit', '--no-fund', `--before=${FROZEN}`, ...['node-llama-cpp', ...parts.map((x) => `@node-llama-cpp/${x}`)].map((x) => `${x}@${ENGINE}`)], { cwd: tmp, signal, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let err = ''; p.stderr!.on('data', (d) => { err = (err + d).slice(-1500) })
    const code = await new Promise<number>((r, j) => { p.on('error', j); p.on('exit', (c) => r(c ?? 1)) }); if (code) throw new Error(`The engine could not be installed. ${err.match(/npm (?:error|ERR!) (?!code|errno)(.+)/)?.[1] ?? 'Check your internet connection.'}`)
    rmSync(this.home, { recursive: true, force: true }); renameSync(tmp, this.home)
  }
  /** Carries on where a broken download stopped. */
  private async getModel(o: Offer, part: string, signal: AbortSignal) {
    for (let tries = 0; ; ) {
      const from = existsSync(part) ? statSync(part).size : 0; if (from >= o.bytes) return
      try {
        const r = await fetch(o.url, { signal, headers: from ? { range: `bytes=${from}-` } : {} }); if (!r.ok || !r.body) throw new Error(`The download site answered ${r.status}`)
        const on = from > 0 && r.status === 206, out = createWriteStream(part, { flags: on ? 'a' : 'w' }); let got = on ? from : 0
        try { for await (const c of r.body) { if (!out.write(c)) await once(out, 'drain'); if (c.length) tries = 0; this.set({ got: (got += c.length) }); if (got > o.bytes) throw new Error('The file is larger than expected') } } finally { await new Promise<void>((x) => out.end(x)) }
        if (got >= o.bytes) return; throw new Error('The connection closed early')
      } catch (e) { if (signal.aborted) throw e; if (++tries > 5) throw new Error(`The download stopped. ${(e as Error).message}. Press the button again to carry on.`); await new Promise((r) => setTimeout(r, Math.min(15_000, 1000 * 2 ** tries))) }
    }
  }
  private async check(o: Offer, part: string, signal: AbortSignal) {
    const h = createHash('sha256'); for await (const c of createReadStream(part, { signal, highWaterMark: 1 << 20 })) h.update(c as Buffer)
    if (h.digest('hex') !== o.sha256) { rmSync(part, { force: true }); throw new Error('The file did not match its checksum, so it was deleted. Try again.') }
  }

  /** The running model, started when it is first needed. */
  llm(): Promise<Llm> { return (this.link ??= this.start().catch((e) => { this.link = null; this.set({ phase: 'failed', error: (e as Error).message }); throw e })) }
  private async start(): Promise<Llm> {
    const id = this.kept(), o = this.offers.find((x) => x.id === id); if (!o) throw new Error('The free model is not on this computer yet')
    this.set({ phase: 'starting', model: id, error: undefined }); const key = randomBytes(18).toString('hex')
    const p = (this.child = spawn(process.execPath, [fileURLToPath(new URL('./engine.js', import.meta.url)), this.home, this.file(o)], { env: { ...process.env, CLEMENTINE_ENGINE_KEY: key }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }))
    let err = ''; p.stderr!.on('data', (d) => { err = (err + d).slice(-2000) }); p.stdin!.on('error', () => {})
    const hello = await new Promise<{ port: number; gpu: string }>((r, j) => {
      const t = setTimeout(() => { p.kill(); j(new Error('The model took too long to start')) }, 240_000); let buf = ''
      p.stdout!.on('data', (d) => { buf += d; const line = buf.split('\n').find((l) => l.startsWith('{"port"')); if (line && buf.includes('\n')) { clearTimeout(t); r(JSON.parse(line)) } })
      p.on('error', (e) => { clearTimeout(t); j(e) }); p.on('exit', () => { clearTimeout(t); j(new Error(`The model stopped while starting. ${/memory|alloc/i.test(err) ? 'This computer may not have enough free memory. Close some programs or choose a smaller model.' : err.split('\n').filter(Boolean).at(-1) ?? ''}`.trim())) })
    })
    // If it dies later, the next question starts it again.
    p.on('exit', () => { if (this.child === p) { this.child = null; this.link = null; this.set({ phase: this.kept() ? 'resting' : 'none' }) } })
    this.set({ phase: 'ready', on: hello.gpu === 'cpu' ? 'processor' : 'graphics card' })
    this.at = { baseUrl: `http://127.0.0.1:${hello.port}/v1`, model: o.name, apiKey: key }; return new OpenAiCompatible(this.at)
  }
  /** Where the running model listens, for the test scripts. */
  private at: ModelConfig | null = null
  async endpoint(): Promise<ModelConfig> { await this.llm(); return this.at! }
  rest() { const p = this.child; this.child = null; this.link = null; p?.stdin?.end(); p?.kill(); if (this.now.phase === 'ready' || this.now.phase === 'starting') this.set({ phase: 'resting' }) }
  async remove() {
    this.cancel(); const p = this.child, gone = p && p.exitCode === null ? once(p, 'exit') : null; this.rest(); await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))])
    for (const o of this.offers) { rmSync(this.file(o), { force: true }); rmSync(this.file(o) + '.part', { force: true }) }
    rmSync(join(this.dir, 'chosen'), { force: true }); if (!this.opts.engine && !process.env.CLEMENTINE_ENGINE) rmSync(this.home, { recursive: true, force: true, maxRetries: 5 })
    this.set({ phase: 'none', model: null, got: 0, total: 0, error: undefined })
  }
  /** Stands in for the model until it runs, so the rest of the app needs to know nothing about starting it. */
  readonly asLlm: Llm = (() => { const self = this, counter = { calls: 0 }; return { get label() { return self.offers.find((o) => o.id === self.now.model)?.name ?? 'Free model' }, get calls() { return counter.calls }, async json<T>(...a: Parameters<Llm['json']>): Promise<T> { const l = await self.llm(); counter.calls++; return l.json<T>(...a) } } as Llm })()
}

/** The npm that came with this Node, or the copy packed with Clementine. */
function npmCli(): string {
  const at = dirname(process.execPath), tries = [join(at, 'npm/bin/npm-cli.js'), join(at, 'node_modules/npm/bin/npm-cli.js'), join(at, '../lib/node_modules/npm/bin/npm-cli.js'), process.env.npm_execpath ?? '']
  const f = tries.find((x) => x.endsWith('npm-cli.js') && existsSync(x)); if (!f) throw new Error('npm was not found beside Node. Install Node from nodejs.org and start Clementine again.'); return f
}
