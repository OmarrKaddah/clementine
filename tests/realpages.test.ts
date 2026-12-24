/** Small pages with the words and shapes that tripped the app on the live sites of 24 December 2026. */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AppEvent } from '../src/application/ports.ts'
import type { Gate } from '../src/domain/case.ts'
import { finished, makeService } from './helpers.ts'

const P: Record<string, string> = {
  uk: '<h1>Apply for a Standard Visitor visa</h1><p>Once your application is submitted you get a reference number: UKVI-2026.</p><p>Your application will not be accepted if you have the right of abode.</p>',
  ukstart: '<h1>Apply for a Standard Visitor visa</h1><p>Once your application has been submitted you will hear from us.</p><a role="button" href="/uklang">Apply now</a>',
  uklang: '<h1>Select your language</h1><form action="/name"><fieldset><legend>Please select your language:</legend><label><input type=radio name=l value=en required> English - please select your language</label><label><input type=radio name=l value=fr> Français - choisir votre langue</label><label><input type=radio name=l value=ar> العربية - الرجاء تحديد اللغة</label></fieldset><button>Next</button></form>',
  name: '<h1>Your name</h1><form action="/end"><label>Surname * <input name=s required></label><label>Shoe size * <input name=z required></label><button>Next</button></form>',
  vfs: '<style>.v{position:fixed;inset:0;background:#0009}.c{position:fixed;bottom:0;background:#fff}</style><h1>Welcome</h1><a href="/name">Start now</a><div class=v id=v></div><div class=c id=c><p>By clicking Accept All Cookies you agree to the storing of cookies.</p><button>Cookies Settings</button><button onclick="v.remove();c.remove()">Accept Only Necessary</button><button onclick="location.href=\'/bad\'">Accept All Cookies</button></div>',
  guardian: '<style>.h{font-size:21px}</style><h3>Personal details</h3><div class=card><div class="h card-header">Personal data</div><div><label for=a>Family name *</label><input id=a required></div></div><div class=card><div class="h card-header"><label class=h>Parental authority (in case of minors)/legal guardian</label></div><div><label for=b>Family name</label><input id=b></div></div><button>Unknown</button>',
  star: '<style>.mandatory::before{content:"* "}</style><h1>Papers</h1><label class=mandatory for=n>Serial code</label><input id=n><label for=o>Nickname</label><input id=o><button>Next</button>',
  bio: '<h1>Select a country to provide your biometrics</h1><form action="/end"><label for=c>Country name <span>Type the name of a country; use the arrow keys</span></label><input id=c name=c required><button>Next</button></form>',
  tab: '<h1>Welcome</h1><a href="/name" target=_blank>Apply now</a>',
  vac: '<h1>Check available visa application centre locations</h1><p>You must select a location.</p><blockquote>Egypt</blockquote><form action="/vac"><p style="color:red" hidden id=e>You must answer this question to continue</p><label><input type=radio name=l value=a> I have identified the location I will use.</label><label><input type=radio name=l value=b> I want to choose a different location.</label><button onclick="fetch(`/pressed`)">Next</button></form>',
  vfsbook: '<h1>Book an appointment</h1><nav><a href="/">Home</a></nav><p><a href="/login" target=_blank>Book now</a></p><a href="/track">Track now</a>',
  login: '<h1>Sign in</h1><form><label>Email <input type=email></label><label>Password <input type=password></label><button>Sign in</button></form>',
  vfsdoor: '<h1>Book an appointment</h1><p><a href="/gone">Book now</a></p>',
  gone: '<h1>Session Expired or Invalid</h1><p>It looks like your session has expired or become invalid.</p><a href="/">Go back to home</a>',
  bookbutton: '<h1>Confirm</h1><button onclick="fetch(`/pressed`)">Book now</button>',
  german: '<html lang=de><h1>VIDEX</h1><select onchange="location.href=\'/name\'"><option selected>Deutsch</option><option>English</option><option>العربية</option></select><form><label>Unbekanntes Feld * <input required></label><button>Weiter</button></form>',
}
let pressed = 0
const srv = createServer((q, r) => { if (q.url === '/pressed') pressed++; r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(P[q.url!.split('?')[0].slice(1)] ?? '<h1>Other page</h1>') }); let base = ''
beforeAll(async () => { await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }); afterAll(() => { srv.close() })
async function visit(path: string) {
  const s = makeService(), c = s.create('schengen', path, `${base}/${path}`); s.setFacts(c.id, { 'identity.surname': 'Linden', 'contact.country': 'Egypt' }); let gate: Gate | undefined
  s.events.on('event', (e: AppEvent) => { if (e.type === 'gate') { gate = e.gate; s.stop(c.id) } }); const end = finished(s, c.id); await s.run(c.id); const run = await end; await s.close(); return { run, gate }
}
describe('what the live sites taught', () => {
  it('a guidance page that mentions a submitted application has sent nothing', async () => { const { run, gate } = await visit('uk'); expect(run.state).not.toBe('done'); expect(gate?.type).toBe('stuck') })
  it('GOV.UK: presses "Apply now", reads the questions in English, and types the name', async () => { const { run, gate } = await visit('ukstart'); expect(run.ledger.map((e) => e.typed)).toEqual(['English - please select your language', 'Linden']); expect(gate?.fields?.map((f) => f.title)).toEqual(['Shoe size']) })
  it('VFS: refuses the extra cookies and starts', async () => { const { run } = await visit('vfs'); expect(run.ledger.map((e) => e.typed)).toEqual(['Linden']) })
  it('VIDEX: never puts the traveller in the box for a parent or guardian', async () => { const { run } = await visit('guardian'); expect(run.ledger.map((e) => `${e.section}: ${e.typed}`)).toEqual(['Personal data: Linden']) })
  it('VIDEX: sees an asterisk that is only drawn', async () => { const { gate } = await visit('star'); expect(gate?.fields?.map((f) => f.title)).toEqual(['Serial code']) })
  it('UK: gives fingerprints in the country the traveller lives in', async () => { const { run } = await visit('bio'); expect(run.ledger[0]?.typed).toBe('Egypt') })
  it('VFS: follows a button that opens a new tab', async () => { const { run } = await visit('tab'); expect(run.ledger.map((e) => e.typed)).toEqual(['Linden']) })
  it('UK: asks the only question on a page before pressing Next', async () => { pressed = 0; const { gate } = await visit('vac'); expect(gate?.type).toBe('question'); expect(gate?.fields?.[0].title).toBe('Check available visa application centre locations'); expect(gate?.fields?.[0].options).toHaveLength(2); expect(pressed).toBe(0) })
  it('VFS: follows the plain link "Book now" to the sign-in, and leaves that to the traveller', async () => { const { run, gate } = await visit('vfsbook'); expect(run.moves?.[0].text).toBe('Book now'); expect(gate?.type).toBe('signin') })
  it('VFS: "Session expired or invalid" right after the way in leads to the person\'s own Chrome', async () => { const { run, gate } = await visit('vfsdoor'); expect(run.moves?.map((m) => m.text)).toEqual(['Book now']); expect(gate?.type).toBe('refused'); expect(gate?.detail).toMatch(/your own Chrome/) })
  it('never presses a "Book now" that is a button', async () => { pressed = 0; const { gate } = await visit('bookbutton'); expect(gate).toBeTruthy(); expect(pressed).toBe(0) })
  it('VIDEX: takes English from the language menu before typing', async () => { const { run } = await visit('german'); expect(run.ledger.map((e) => e.typed)).toEqual(['Linden']); expect(run.moves?.[0].text).toBe('English') })
}, 40_000)
