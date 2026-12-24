# What Clementine is built to do, and where that came from

Clementine does the same job as commercial visa agents such as Veeza AI. It was written independently. This page records the sources, so that anyone can check.

## Rules

- The description below comes only from public pages: Y Combinator's company page, press coverage, directory listings and Veeza's public marketing pages, read on 23 and 24 December 2026.
- The code was written without signing in to Veeza's service, inspecting its code or network traffic, or using private information.
- No text, artwork, names or layout were copied. The interface was designed before Veeza's landing page was opened.
- Contributors who have worked at Veeza, or have seen anything private from it, should not work on the matching part.

## The job, feature by feature

"Said" is what the public pages describe. "Ours" is where Clementine stands. "Better" is how ours should beat it.

| # | Said | Ours | Better |
|---|---|---|---|
| 1 | Pick a destination: 33 on the launch page, about 13 with a package | Four rule packs: Schengen, UK, US, practice | A pack is one file that anyone can add |
| 2 | A passport photo becomes details | Built, proved by check digits | Shows where every value came from |
| 3 | Guided chat collects the rest | Built. Free chat needs a model | Asks once, never twice |
| 4 | Translate Arabic documents to English | Built. Not yet run with a real model | Original and translation side by side |
| 5 | Check documents against the embassy's rules and flag what is missing | Built, fixed rules | |
| 6 | A second model attacks the file for mistakes | Built. Not yet run with a real model | Every objection must quote the file |
| 7 | Fill the official forms with computer use agents | Built. Runs on live portals with an open model, but no real application has been finished | Code decides what may be pressed |
| 8 | A picture of each page before sending | Built | |
| 9 | A person reviews every file | The applicant does, with sources | Optional: share the file with someone you trust |
| 10 | Write the cover letter and day-by-day itinerary | Built | |
| 11 | Watch appointments all day, book one when it opens | Practice portal only | |
| 12 | A public board: earliest appointment for each country | Missing | |
| 13 | Up to five travellers, same time slot where possible | Shared trip details only | |
| 14 | WhatsApp for starting, updates and help | Telegram, ntfy, webhooks | |
| 15 | Read a connected mailbox for messages from visa authorities, and draft replies for the person to send | Missing | |
| 16 | Keep documents encrypted for the next trip | Built, on the person's own computer | Nobody else can open them |
| 17 | A pack to print, with the appointment | Built | |
| 18 | Follow progress at every step | Built | |
| 19 | Voice assistant that answers questions | Missing | |
| 20 | Quizzes: trip finder, strength of the application, readiness reminder | Checks cover part of the second | |
| 21 | English and Arabic | English only | |

### Limits they state

No promise of a visa or of an appointment date. France, Germany and the Netherlands are early access or paperwork only. The service fee is returned if no appointment can be booked, not if the visa is refused.

### Not found in public

How their agents recover from errors, how they handle person checks and sign-ins on portals, which models they use, how often they check for appointments, and how often any of it fails.

## Sources

- https://www.ycombinator.com/companies/veeza-ai
- https://enterpriseam.com/egypt/2026/08/10/one-egyptian-founder-and-ai-enthusiast-is-out-to-fix-the-broken-visa-process-plaguing-residents-of-the-global-south/
- https://runtimewire.com/article/veeza-ai-launches-visa-agent-for-travelers
- https://www.veeza.ai/en/guides/ai-visa-agent
- https://www.veeza.ai/en/sweden-schengen-visa
- https://www.veeza.ai/en, /en/privacy, /en/terms, /en/early-access, /en/guides/ivisa-vs-atlys-vs-veeza
- https://www.ycombinator.com/launches/VrY-veeza-ai-ai-tourist-visa-agent-for-people-with-weak-passports
- https://www.launchvideo.com/directory/veeza-ai

## Hosted version (planned, not built)

- Free: everything runs on the user's computer, in the app's own browser or the user's own Chrome, with their own model or API key.
- Paid: one disposable cloud computer per application. The user types logins into it directly. It is wiped, logins included, when the application is done. For appointment watching the user picks "delete now" or "delete once booked".
- Some portals refuse cloud browsers (VFS Global did in our test). Those steps run in the user's own Chrome instead. Nothing disguises the browser or passes a person check.
