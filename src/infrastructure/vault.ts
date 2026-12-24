import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

/**
 * AES-256-GCM files, one per record. With a passphrase the key is derived from it and never stored.
 * Without one, a random key sits in key.bin (0600) beside the data: that protects a copied record, not a copied folder.
 */
export class WrongPassphrase extends Error {}
/** True when the folder needs a passphrase to open. */
export const locked = (dir: string) => existsSync(join(dir, 'check')) && !existsSync(join(dir, 'key.bin'))
const derive = (passphrase: string, salt: Buffer) => scryptSync(passphrase, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 << 20 })

export class Vault {
  private key: Buffer
  constructor(readonly dir: string, passphrase = process.env.CLEMENTINE_PASSPHRASE) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = (n: string) => join(dir, n)
    const once = (n: string, bytes: number) => {
      if (!existsSync(file(n))) writeFileSync(file(n), randomBytes(bytes), { mode: 0o600 })
      return readFileSync(file(n))
    }
    this.recover()
    // Never make a new key beside a locked file: that would hide the lock and shut the owner out.
    if (locked(dir) && !passphrase) throw new WrongPassphrase('This file needs its passphrase.')
    this.key = passphrase && !existsSync(file('key.bin')) ? derive(passphrase, once('salt.bin', 16)) : once('key.bin', 32)
    // Fail at start-up with a clear message instead of on the first read.
    if (existsSync(file('check'))) { try { this.open(readFileSync(file('check'))) } catch { throw new WrongPassphrase('That passphrase does not open this file.') } }
    else writeFileSync(file('check'), this.seal(Buffer.from('clementine')), { mode: 0o600 })
  }
  get hasPassphrase() { return !existsSync(join(this.dir, 'key.bin')) }
  opens(passphrase: string) { try { const k = derive(passphrase, readFileSync(join(this.dir, 'salt.bin'))); return k.equals(this.key) } catch { return false } }
  private all(d = this.dir, at = ''): string[] { return existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? this.all(join(d, e.name), `${at}${e.name}/`) : e.name.endsWith('.enc') ? [at + e.name] : [])) : [] }
  /**
   * Changes the passphrase, or removes it. Every record is written again beside the old one first, then a marker says the
   * new set is complete, and only then is the old one replaced. A power cut leaves one whole set or the other.
   */
  setPassphrase(passphrase: string | null) {
    const names = this.all(), next = `${this.dir}/next`, salt = randomBytes(16), old = this.key, key = passphrase ? derive(passphrase, salt) : randomBytes(32)
    rmSync(next, { recursive: true, force: true }); mkdirSync(next, { recursive: true, mode: 0o700 })
    for (const n of names) { this.key = old; const data = this.open(readFileSync(join(this.dir, n))); this.key = key; mkdirSync(dirname(join(next, n)), { recursive: true, mode: 0o700 }); writeFileSync(join(next, n), this.seal(data), { mode: 0o600 }) }
    this.key = key; writeFileSync(join(next, 'check'), this.seal(Buffer.from('clementine')), { mode: 0o600 }); writeFileSync(join(next, passphrase ? 'salt.bin' : 'key.bin'), passphrase ? salt : key, { mode: 0o600 })
    writeFileSync(join(next, 'complete'), passphrase ? 'salt.bin' : 'key.bin'); this.recover()
  }
  /** Finishes a passphrase change that was cut short after its marker, and drops one that was cut short before it. */
  private recover() {
    const next = join(this.dir, 'next'); if (!existsSync(next)) return
    if (existsSync(join(next, 'complete'))) {
      const kind = readFileSync(join(next, 'complete'), 'utf8')
      for (const n of this.all(next)) { mkdirSync(dirname(join(this.dir, n)), { recursive: true, mode: 0o700 }); renameSync(join(next, n), join(this.dir, n)) }
      for (const n of ['check', kind]) if (existsSync(join(next, n))) renameSync(join(next, n), join(this.dir, n))
      rmSync(join(this.dir, kind === 'salt.bin' ? 'key.bin' : 'salt.bin'), { force: true })
    }
    rmSync(next, { recursive: true, force: true })
  }
  private seal(data: Buffer) {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv)
    const body = Buffer.concat([c.update(data), c.final()])
    return Buffer.concat([iv, c.getAuthTag(), body])
  }
  private open(buf: Buffer) {
    const d = createDecipheriv('aes-256-gcm', this.key, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28))
    return Buffer.concat([d.update(buf.subarray(28)), d.final()])
  }
  private path(name: string) {
    if (!/^[\w-]+(\/[\w-]+)*$/.test(name)) throw new Error('Bad record name')
    return join(this.dir, name + '.enc')
  }
  writeBytes(name: string, data: Buffer) {
    const p = this.path(name); mkdirSync(dirname(p), { recursive: true, mode: 0o700 })
    writeFileSync(p + '.tmp', this.seal(data), { mode: 0o600 }); renameSync(p + '.tmp', p)
  }
  readBytes(name: string): Buffer | null { const p = this.path(name); return existsSync(p) ? this.open(readFileSync(p)) : null }
  write(name: string, value: unknown) { this.writeBytes(name, Buffer.from(JSON.stringify(value))) }
  read<T>(name: string): T | null { const b = this.readBytes(name); return b ? (JSON.parse(b.toString()) as T) : null }
  list(folder: string): string[] { const d = join(this.dir, folder); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.enc')).map((f) => f.slice(0, -4)) : [] }
  remove(name: string) { rmSync(this.path(name), { force: true }) }
}

/** A backup is one file, locked with its own passphrase, so it can sit in a mail or a cloud folder. */
export function packBackup(records: Record<string, string>, passphrase: string): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', derive(passphrase, salt), iv), body = Buffer.concat([c.update(gzipSync(JSON.stringify(records))), c.final()])
  return Buffer.concat([Buffer.from('CLEM1'), salt, iv, c.getAuthTag(), body])
}
export function openBackup(b: Buffer, passphrase: string): Record<string, string> {
  if (b.subarray(0, 5).toString() !== 'CLEM1') throw new WrongPassphrase('This is not a Clementine backup.')
  try { const d = createDecipheriv('aes-256-gcm', derive(passphrase, b.subarray(5, 21)), b.subarray(21, 33)); d.setAuthTag(b.subarray(33, 49)); return JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(49)), d.final()])).toString()) } catch { throw new WrongPassphrase('That passphrase does not open this backup.') }
}
