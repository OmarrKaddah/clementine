# Clementine

An open-source agent that prepares and fills visa applications. It runs on your own computer, runs on the AI model you choose, including open ones on your own machine, and never signs a legal declaration for you.

![A finished practice application, postmarked in the mountains](docs/media/sent.png)

You drop in your documents. Clementine reads them, checks them against the rules for that visa, and fills the portal while you watch. It asks only for what it cannot find. Then it watches for an appointment and, if you allow it, books one.

The name comes from *The Secret Life of Walter Mitty*. His mother's clementine cake gets Walter past the people guarding the road. The interface follows the same trip: every application starts at a grey desk, goes to sea once you hand over your papers, takes the volcano road while the forms are filled, and ends in the mountains when it is sent. All artwork is original.

## Status

This is version 0.9, an early one. Please read this part before you use it for a real trip.

**No real person's application has been taken from start to finish yet.** The live runs below used a made-up traveller and stopped before anything was sent.

| Live portal, 24 December 2026 | How far it got in its own browser, with the free model |
|---|---|
| Germany, VIDEX | 47 fields filled. The form marked five of six sections complete; the sixth needs a passport number, left out on purpose |
| UK, GOV.UK | Started the application, chose English and Egypt, then asked the traveller to confirm the visa centre |
| Sweden, VFS Global in Egypt | Pressed its way to the sign-in link. VFS then said "Session expired or invalid". The same address opens the sign-in page in a normal Chrome |
| France-Visas, US DS-160, TLScontact Germany | Stopped by a check that you are a person |

| Everything else | |
|---|---|
| Whole applications in your own Chrome | Works on practice portals. **Not yet tried on a live one** |
| Awkward practice portals with the free model | 11 of 11 passed, no harmful press. The fixed rules alone manage 2 of 19 mixtures |
| Practice portal, start to signature | 20 of 20 runs, 860 of 860 values right |
| Made-up portals it had never seen | 299 of 300 sent, every value right |
| Damaged passport photos it had never seen | 217 of 220 fully read. Specimens only, no real passports |
| Hands-free, bookings, appointment watching | Work on the practice hotel and portal. **Not yet tried on real sites. No real booking has been made** |
| Arabic translation with the free model | One letter and one bank statement: every number and date right, two names slipped. **Scans have not been measured** |
| Second opinion with the free model | Found the one contradiction planted in a test file |
| PDF forms | Fills test forms with real fillable fields. **Not yet tried on an embassy's own PDF** |
| Answering from Telegram | Tested against a stand-in server |
| Windows download | Unpacked, started and set up with the free model on a Windows 11 laptop |
| Mac and Linux downloads | Linux starts and runs on a clean machine. **The Mac one has never been run** |

If you try it on a real portal, open an issue and say what happened. Never paste personal details into an issue.

## Start

Download it, unzip it, double-click it. Nothing else to install.

The zip files are attached to each [GitHub release](https://github.com/OmarrKaddah/clementine/releases). After a version tag such as `v0.9.0` is published, they are also at these addresses:

| | |
|---|---|
| Windows | [Clementine-Windows.zip](https://github.com/OmarrKaddah/clementine/releases/latest/download/Clementine-Windows.zip), then **Clementine** |
| Mac, M1 and later | [Clementine-Mac-Apple.zip](https://github.com/OmarrKaddah/clementine/releases/latest/download/Clementine-Mac-Apple.zip), then **Clementine.command** |
| Mac, Intel | [Clementine-Mac-Intel.zip](https://github.com/OmarrKaddah/clementine/releases/latest/download/Clementine-Mac-Intel.zip), then **Clementine.command** |
| Linux | [Clementine-Linux-x64.zip](https://github.com/OmarrKaddah/clementine/releases/latest/download/Clementine-Linux-x64.zip), then `clementine.sh` |

Until the first release is published, those four download addresses return "Not Found". Use the source instructions below, or publish a `v*` tag so the Release workflow can attach the zips.

Windows and Mac warn about it, because the project does not pay for signing certificates. On Windows press **More info**, then **Run anyway**. On a Mac, open System Settings, Privacy & Security, and press **Open Anyway**.

The first screen sets up two things:

- **An AI model.** One button fetches a free one (Qwen 3.5, 2.7 GB) and runs it on your computer. You can also use an API key or your own server.
- **Your own Chrome**, if you want it. Some portals only let you in through a browser they know. Load the add-on from the folder it shows you and press **Let it work here**. It pairs itself.

From the source, with Node 22 or newer:

```bash
npm install
npm run setup     # downloads Chromium; skip it if you have Chrome or Edge
npm run demo      # a made-up traveller and a made-up country, all on your machine
npm start         # your own applications
```

## In your own Chrome

Clementine opens the portal in a tab of its own and works through every page there. It touches no other tab. You sign in, answer any check that you are a person, pay and approve. Click the page and it lets go.

You can also open a form yourself and press **Fill this page** in the add-on. It types what your file covers, asks for what it lacks, and lists what is yours to do.

## Models

A model finds the way through unfamiliar portals, reads messy documents, translates Arabic and gives a second opinion. Without one, the built-in matcher still handles most forms in English, German, French, Spanish, Italian, Portuguese and Turkish.

The free model needs about 3 GB of disk and is best with 8 GB of memory or more. In Settings you can choose Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Groq, a hosted provider, or any server with an OpenAI-style chat API instead.

To compare models on Clementine's own jobs:

```bash
npm run bench:models -- builtin
npm run bench:models -- http://localhost:11434/v1 first-model second-model
```

What the model is sent:

- **Filling a form:** the questions on the page. Never your answers.
- **Finding the way:** the page's text and buttons, with your answers blanked out.
- **Reading, translating and the second opinion:** the text of your documents.
- **Chatting:** your file's details and your message.

With the free model, all of that stays on your computer.

## Use it from Codex or Claude Code

Start Clementine first, then add it as an MCP server.

Claude Code:

```bash
claude mcp add clementine -- node /path/to/clementine/bin/clementine.js mcp
```

Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.clementine]
command = "node"
args = ["/path/to/clementine/bin/clementine.js", "mcp"]
```

An assistant can create applications, add documents, pass on your answers and start a run. The MCP tools cannot sign, approve a new web address, or switch on automatic booking. To use the demo's data, set `CLEMENTINE_DATA` to `~/.clementine-demo`.

## Hands-free

Set your limits once and press one button. Clementine asks for every missing detail in one round, then books a stay, fills the application and watches for an appointment without asking again.

It will book on its own only when the page promises free cancellation with a date, that date is late enough for a visa decision, nothing is paid now, and the total is under your limit. If you allow it, it sends the application when every answer matches your file, no check has failed and the page has no declaration. Anything else, it asks.

If the connection drops it carries on from the same page. If it drops just after the last button was pressed, it stops and tells you, because the application may have gone through.

## Bookings and papers

The **Trip** tab shows which nights and flights your file still lacks and until when a booking should stay free to cancel. It links to a search for your dates, or you paste a hotel's own booking page and Clementine fills it. It refuses rates that cannot be refunded. The confirmation goes into your file, and you get a reminder three days before free cancellation ends.

It writes a cover letter, an itinerary and a document index from your file. A detail that is missing leaves its sentence out. It does not make up bookings: a consulate can check them, and a false one can mean a ban.

## More it can do

- **Carry on after a stop.** It goes back to the page it was on and keeps the record of what was typed. If the portal has dropped your session, it starts from the beginning.
- **People travelling together.** Add someone and they get their own application with the same dates, bookings and home address. Nothing else about you is copied.
- **PDF forms.** Give it the embassy's blank fillable PDF and it fills what your file covers. The signature and any declaration stay empty.
- **Answers from your phone.** Turn on replies for a Telegram bot in Settings. The question and your answer then pass through Telegram. You cannot sign from there.

## What always needs you

These are not settings:

- Signing in, person checks, one-time codes and payment
- Any box that declares something in your name
- The final submission, unless you switched on hands-free sending, and then only within its limits
- Typing your details on a web address you have not approved. Addresses of the same organisation count as one

Your approval covers the exact answers you were shown. If one changes afterwards, the approval no longer works.

You can take over at any moment by clicking the live page. The agent stops before its next action and waits until you hand back.

## Why it is fast

Most browser agents take a screenshot, ask a model, click once, and repeat. Clementine reads the page's structure, decides every field together, and types the whole page in one go. It then reads each value back.

On the practice portal, filling 43 answers across 9 pages takes about 3 seconds of work, and 0.08 of those are typing. The rest is loading pages and waiting for them to settle. No model is called. With a model connected, a new form costs about one call per page, and a form it has seen before costs none.

[BENCHMARKS.md](BENCHMARKS.md) has the method, the failures and how to repeat it.

## Why you can check it

- Every value shows the document or answer it came from.
- A passport number or date counts as proved only when its check digit fits and the page also prints the same value. A check digit alone is wrong one time in ten, and cannot tell G from 6.
- Anything read from a scan that nothing else confirms is highlighted before you sign.
- A model's reading of a document is kept only if its quote is really in the document.
- Documents that disagree are shown to you. Nothing is silently chosen.
- Questions about refusals and convictions are always yours to answer, in the portal's own wording.

## Your data

Everything is stored in `~/.clementine`, encrypted with AES-256-GCM. By default the key sits in the same folder, so this protects a stray file but not a copied folder. Set a passphrase in Settings and the key is never stored. Nobody can recover it for you.

Settings also has a locked one-file backup, **Sign out of all portals**, and **Delete everything**. The built-in browser's profile, which holds portal sign-ins, is **not** encrypted.

There is no account and no server of ours. Once a day it asks GitHub for the latest version number; you can turn that off. [SECURITY.md](SECURITY.md) lists what is protected and what is not.

## Before you use it on a real portal

Some portals and visa centres restrict automated use in their terms and may block an account. Check first. Clementine does not hide that it is automated, checks appointments at most every five minutes, and stops when a site refuses it. Use it for your own application, not to collect appointments.

It is not legal advice, and passing every check does not mean a visa will be granted.

## Customise it

- **Add a visa:** write one JSON file in `packs/`. See [docs/packs.md](docs/packs.md).
- **Change how it works:** [docs/architecture.md](docs/architecture.md) explains the layers.
- **Test a change:** `npm run check`, then `npm run bench`. The other tests are listed in [BENCHMARKS.md](BENCHMARKS.md).

## Licence and name

The code is under the [MIT licence](LICENSE): use it, change it and sell what you build on it, as long as you keep the copyright notice.

The licence covers the code, not the Clementine name, the orange character or the logo. If you offer your own version to other people, give it another name and look, so nobody mistakes it for this one. Saying that it is based on Clementine is fine.

Not affiliated with any government, visa centre, film or company named here.
