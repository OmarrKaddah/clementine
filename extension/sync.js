// The companion reads pages with the same code as the app. This copies it in.
import { copyFileSync } from 'node:fs'
copyFileSync(new URL('../src/infrastructure/inpage.js', import.meta.url), new URL('./inpage.js', import.meta.url))
