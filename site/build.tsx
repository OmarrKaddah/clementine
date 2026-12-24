/** Puts the app's own artwork into the project page. Run `npm run build:site` after changing page.html or the scenery. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createElement as h, type ReactElement } from 'react'
import { renderToStaticMarkup as html } from 'react-dom/server'
import { Clementine, Fruit, Scene, Stamp } from '../web/src/Scene.tsx'
const css = readFileSync('web/src/styles.css', 'utf8'), between = (a: string, b: string) => css.slice(css.indexOf(a), css.indexOf(b))
// The page is always by day, so the night colours stay behind.
const look = [between('/* Scenery.', '/* Ticket'), css.split('\n').filter((l) => /^\.stamp[{:]/.test(l)).join('\n'), between('/* Clementine herself', '.gate{')].join('\n').split('\n').filter((l) => !l.startsWith('@media(prefers-color-scheme')).join('\n') + '\n@media(prefers-reduced-motion:reduce){*{animation:none!important}}'
const art: Record<string, ReactElement> = { face: h(Clementine, { size: 40 }), fruit: h(Fruit, { done: 1, size: 88 }), road: h(Scene, { stage: 'road', moving: true, children: h('h1', null, 'Go see the world. I’ll do the forms.') }), peaks: h(Scene, { stage: 'peaks', children: h('h2', null, 'Why the name') }) }
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string; license: string; homepage: string }, live = JSON.parse(readFileSync('site/real.json', 'utf8')) as { note: string; portals: { name: string; result: string }[] }
const words: Record<string, string> = { repo: pkg.homepage, latest: `${pkg.homepage}/releases/latest/download/`, version: pkg.version, licence: pkg.license.replace(/-3\.0.*/, ''), realnote: live.note, real: live.portals.map((p) => `<div><dt>${p.name}</dt><dd>${p.result}</dd></div>`).join('') }
writeFileSync('site/index.html', readFileSync('site/page.html', 'utf8').replace('/*scenery*/', () => look).replace(/\{\{(\w+)\}\}/g, (_, k: string) => words[k]!).replace(/<!--(\w+)(?: (\w+))?-->/g, (_, k: string, t?: string) => html(k === 'stamp' ? h(Stamp, { type: t as never, have: true }) : art[k]!)))
