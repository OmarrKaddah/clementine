# How it is built

Dependencies point inwards. `domain` knows nothing about browsers, files or models.

| Folder | Holds |
|---|---|
| `src/domain` | Facts and where they came from, passport check digits, dates, countries, label matching, checks |
| `src/application` | Cases, runs, gates, appointment watching, the assistant |
| `src/infrastructure` | Browser, encrypted storage, model client, document reading, notifications |
| `src/interface` | Local web server, command line, MCP |
| `web` | The interface |
| `sandbox` | The practice country and its documents |
| `bench` | Generated portals, damaged photos, paperwork, label sets, model ranking |

## One page of a run

1. `inpage.js` lists every control with its label, group and headings. It reads frames and shadow DOM. An embedded page from another address is filled only after the applicant approves that address.
2. `mapping.ts` decides which fact each control wants: first from what it has learned about this site, then the built-in lexicon, then at most one model call for the page. The model can only choose from the list of facts or say null.
3. `resolve.ts` turns the fact into the right keystrokes or option. If the form has no matching option, it refuses and asks.
4. The page is typed in one round trip. Values that did not hold are retyped with real key presses.
5. Once the page is quiet, it is read again. New questions go round once more.
6. Anything missing becomes one gate with every open question on it.
7. The next button is pressed. Buttons that may send, sign or pay go to the signature or payment gate. A button it does not recognise is left for the person.

## Finding the way

When no known button moves a page on, `pilot.ts` asks a model for one move: press, scroll, wait, go back, or call the person. The model sees the page's text and buttons with the applicant's answers blanked out. Code then gives a verdict: press, needs a signature, belongs to the person, or no. The model can make that stricter, never looser. A move that worked is remembered for that page.

## Where a page is worked on

The runner talks to a `Portal` and does not know which kind it has.

- **Its own browser.** `browser.ts`, a Chromium, Chrome or Edge that Clementine starts.
- **Your Chrome.** `chrome.ts` hands orders to `extension/`, which asks for them by long polling. It acts only in tabs it opened and only calls the page reader's own functions by name.

The add-on can also fill the page you have open, through `companion.ts`. It then presses nothing.

## The free model

`localmodel.ts` fetches a pinned engine (node-llama-cpp) with npm and a GGUF file with a pinned checksum, then runs `engine.js` as a process of its own. That answers the same chat calls as a hosted model, only on this computer and only with a key made for that run. Page text is never read as a control token.

## The download

`scripts/release.mjs` compiles the source, keeps only what running needs, and adds Node and npm. `scripts/smoke.mjs` starts the result with an empty home folder.

## Reading a passport photo

1. `image.ts` evens out the light, keeps only letter-sized marks, and finds the angle at which they line up in rows.
2. The two machine readable lines switch between ink and paper far more often than any other row, so they stand out wherever they are.
3. A small recogniser trained only on that typeface reads the strip. A general one reads the rest of the page at the same time.
4. `mrz.ts` tries each alignment and look-alike letter against the check digits. `documents.ts` then looks for the same value in the printed part.

The recogniser is `mrz.traineddata` from DoubangoTelecom/tesseractMRZ, BSD 3-Clause. Its licence is beside it.

## Why page text cannot take over

Nothing on a page is ever treated as an instruction. The model sees labels as data, and its only possible output is a fact key from a fixed list. Clicking, submitting and choosing addresses are ordinary code.

The remaining risk is a hostile page with a convincing label. Address approval and the review before signing are the protection there.

## Trade-offs

- **Structure over pixels.** Fast and exact on forms. It cannot use a form drawn on a canvas.
- **Works without a model.** But labels outside its seven languages mostly need one, or your help. The interface itself is English only.
- **One process, plain encrypted files.** Easy to inspect. Not built for many users on one server.
