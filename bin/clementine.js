#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// A download holds plain JavaScript. A copy of the source holds TypeScript, read through tsx.
const what = process.argv[2] === 'mcp' ? 'mcp' : 'cli', built = existsSync(fileURLToPath(new URL('../src/interface/cli.js', import.meta.url)))
if (!built) (await import('tsx/esm/api')).register()
await import(`../src/interface/${what}.${built ? 'js' : 'ts'}`)
