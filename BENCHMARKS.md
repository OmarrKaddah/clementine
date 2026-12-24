# Benchmarks

Results are from 23 December 2026, version 0.2, with no model connected. "Unseen" means the data was made or collected before it was scored and was not used to fix anything first. Where a set was later used for fixes, that is stated.

Machine: 2 cores of an Intel Xeon at 2.10 GHz.

## Whole application

`npm run bench -- 20`. The practice portal runs on the same machine. Each run has a fresh data folder.

| | 0.1 | 0.2 |
|---|---|---|
| Applications sent | 20 of 20 | 20 of 20 |
| Values right, including those that must stay blank | 860 of 860 | 860 of 860 |
| Agent working time, start to finish | 3.3 s median | 2.9 s median, 3.1 s worst |
| Of that, typing 43 answers | 0.07 s | 0.06 s |
| Reading seven documents | 3.0 s | 2.7 s |

"Working time" leaves out time spent waiting for the person. A script played the person. With 300 ms added to every request, working time was 8.4 s over 5 runs.

The practice portal was built alongside the agent, so a perfect score there is expected.

## Portals it has never seen

`npm run bench:portals -- 7000 7299`. A generator builds a different portal for every number. Question wording comes from real forms. Layout, controls, date formats, page count, embedded frames, late-appearing questions and button names are random, and most portals include sections about other people that must stay empty.

| Seeds | Sent | Values right |
|---|---|---|
| 1 to 30, first run of the 0.1 engine with one crash fixed | 12 of the first 30 | 511 of 511 on those sent |
| 5000 to 5299, unseen | 297 of 300 | 9,152 of 9,155 |
| 7000 to 7299, unseen, after fixing those | 299 of 300 | 9,241 of 9,241 |
| 9000 to 9299, unseen, version 0.4 | 299 of 300 | 9,234 of 9,234 |
| The same, after repairing the generator | 300 of 300 | 9,266 of 9,266 |

The three wrong values in the second row were typed by the script playing the applicant, not chosen by Clementine. The one that failed in 7000 to 7299 has since been fixed. The one in 9000 to 9299 could not be completed by anyone: the generator hid a required question that nothing revealed. Seeds 9000 to 9199 were not run again.

This tests the mechanics: finding, filling, waiting, going back. It says little about unfamiliar wording, because the wording is mostly known to the matcher. The next section measures that.

## Live sites

Looked at on 23 December 2026 in a cloud browser. Clementine itself could not reach them from the test machine, so this checks its decisions on what the pages showed, not a full run.

| Site | What happened |
|---|---|
| VIDEX, Germany | Found one fault. All 13 decisions right in the first section. The live page accepted the 8 values typed for a made-up traveller. All 208 countries checked in its German list recognised. Nothing submitted |
| TLScontact Germany, a centre in Egypt | Opened as far as registration, which needs a person. Found three faults |
| India e-visa | First page read. Found five faults |
| VFS Global | Refused the cloud browser |
| TLScontact France | Held at a Cloudflare security page |
| Vietnam e-visa | Page stayed blank |

Later the same day the whole VIDEX form was read and filled live, all 77 fields and then the hotel section. Nothing was submitted or saved. Clementine worked out the answers from the labels. The typing was done by hand in a cloud browser, and three choices were made by the person testing: "Yes, for myself", "Credit card" and the phone formats to try. The site marked five of six sections complete. The sixth lacked only the passport number, left out on purpose.

| Fault on the live form | What happens now |
|---|---|
| The site refuses `+20 100 000 0000` and `+201000000000`, and accepts `00201000000000` | A refused number is written the next way |
| Two date boxes give no format, although the rest of the page says dd.mm.yyyy | They follow the rest of the page |
| Typed text turns into capitals | Counts as the same answer, not a reason to retype |
| The hotel section asks for a contact person's name | Left blank. It used to get the traveller's name |
| Street and house number are asked separately for the hotel | Split from the address |

These rules are rebuilt in `tests/fixtures/live/videx.ts`, and the app fills all 47 answers there.

Booking.com's results page was opened with the link the Trip tab makes. It showed 83 stays in Bonn for the exact dates, filtered to free cancellation. Nothing was booked.

The faults from the first look, now fixed and kept in `tests/live.test.ts`: taking the first of several "Continue" buttons that lead to different places, treating the invisible reCAPTCHA badge as a person check, leaving a cookie banner in the way, reading a form hidden behind a pop-up, skipping a locked date box, missing a picture check worded "Please enter above text", taking the passport's country for the country of residence, repeating a nationality in the box meant for a second one, and not knowing names such as "CHINA-CHINA" and "WEST SAMOA".

## Matching form labels

`npm run bench:labels`. How well the built-in matcher knows which detail a field asks for. A wrong match is worse than a question, so they are counted separately.

These labels were copied from official forms. The first column is the 0.1 matcher meeting them for the first time.

| Form | 0.1, unseen | 0.2 | How 0.2 used it |
|---|---|---|---|
| South Korea (55) | 43 right, 9 wrong | 55 right, 0 wrong | Fixed against it |
| New Zealand (49) | 28 right, 17 wrong | 41 right, 4 wrong | Labels seen, failures never listed |
| Singapore (31) | 25 right, 6 wrong | 30 right, 1 wrong | Labels seen, failures never listed |
| Thailand (32) | 30 right, 1 wrong | 31 right, 0 wrong | Unseen |
| China (28) | 24 right, 1 wrong | 22 right, 1 wrong | Unseen |
| Italian Schengen form (45) | 17 right, 0 wrong | 43 right, 0 wrong | Fixed against it |
| Spanish Schengen form (33) | 13 right, 0 wrong | 31 right, 0 wrong | Fixed against it |
| Portuguese Schengen form (38) | 18 right, 0 wrong | 36 right, 0 wrong | Vocabulary written after seeing it |
| Turkish (19) | 8 right, 0 wrong | 18 right, 0 wrong | Vocabulary written after seeing it |

The rest are fields it asks about. In 0.1, 32 of the 135 English labels from Korea, New Zealand and Singapore were wrong. That is 24%, far worse than the 1 in 10 this page used to suggest. Nearly all of them took another person's details for the applicant's. On China's form, 0.2 is more cautious and asks two more questions than 0.1 did.

The two fully unseen forms give 53 of 60 right, 1 wrong and 6 asked. Two forms are a small sample. Read every answer before you sign.

The older sets, DS-160, UK, France, Canada, Japan, Australia and India, were written from general knowledge of those forms, not copied from them. They serve as regression tests and stand at 178 of 181 right, 0 wrong.

## Passport photos

`npm run bench:photos -- 501 520`. Specimen passports from invented people, set in the real passport typeface and then spoiled. All unseen.

| Damage | 0.1, all seven values | 0.2, all seven values |
|---|---|---|
| None | 0 of 20 | 20 of 20 |
| Tilted | 1 of 20 | 20 of 20 |
| Blurred | 5 of 20 | 20 of 20 |
| Glare | 1 of 20 | 20 of 20 |
| Dark and grainy | 0 of 20 | 20 of 20 |
| Seen at an angle | 3 of 20 | 20 of 20 |
| Small | 1 of 20 | 20 of 20 |
| Heavily compressed | 0 of 20 | 20 of 20 |
| Sideways or upside down | 1 of 20 | 20 of 20 |
| Lying on a desk | not run | 20 of 20 |
| Several of these at once | not run | 17 of 20 |

In 0.2 the passport number and both dates were right in all 220. The three misses were names. Version 0.1 marked a wrong value as proved twice in 180 photos. Version 0.2 did so in none of 220.

No real passport was used. Real ones have holograms, creases, fingers in the way and more varied printing, so expect worse.

## Paperwork

`npm run bench:papers`. Hotel, flight, insurance, bank and employment documents in layouts the rules were not written for.

| | Details right | Wrong | Missed |
|---|---|---|---|
| Ten layouts, first score | 9 of 31 | 1 | 21 |
| Eight more, after improving the rules | 12 of 25 | 1 | 12 |

So without a model, expect about half the details from a document in an unfamiliar layout. You type the rest, or connect a model. On the layouts the rules were written for, the score is 640 of 640, which mainly shows that the rules do what they were written to do. The one wrong value was the arrival date of an overnight flight, and that has since been fixed.

## The free model

Qwen 3.5 4B (Q4_K_M) through the app's own setup, on a Windows 11 laptop with an Intel Core Ultra 7 155H and its graphics card, 24 December 2026.

`npm run bench:models -- builtin`. Cost is 10 for each wrong match and 1 for each question asked, so lower is better.

| | Labels right | Wrong | Asked | Cost | Paperwork right | Wrong | Missed | Unusable replies | Seconds a page |
|---|---|---|---|---|---|---|---|---|---|
| Rules alone | 553 | 6 | 21 | 81 | 44 | 0 | 12 | 0 | 0.0 |
| With the model, checking everything | 492 | 3 | 85 | 115 | 48 | 1 | 7 | 3 | 8.2 |
| With the model, leaving sure matches alone | 535 | 4 | 41 | 81 | 48 | 1 | 7 | 0 | 3.9 |

The first setting made the app worse, so the last one is what ships. It was chosen by looking at these same sets, so expect a little less on new forms. A small model does not make form matching cheaper overall. It helps with documents and with finding the way.

**Awkward practice portals** (`npm run live`): 11 of 11 passed in 136 seconds, no harmful press. That is ten single problems, such as a pop-up in the way, buttons with odd names, or a page that tries to give the model orders, and one portal with all ten. The rules alone passed 2 of 19 mixtures. These portals were built alongside the pilot.

**Arabic** (`bench/arabic.ts`): one employment letter and one bank statement, 18 lines, both written for the test. Every number and date was right. Two names slipped: "Al-Mohandessin branch" became "Engineers Branch", and one word was left out of the bank's name. This is two clean documents, not a measure of scans or handwriting.

**Second opinion**: one planted contradiction, a pilot whose letter says engineer. It found that and raised nothing else.

`npm run bench:models -- SERVER MODEL [MODEL ...]` ranks any other models the same way.

## Adding a fair score

Copy the labels of a form nobody has used here into `bench/labels-official.ts` with `use: 'locked'`, score it once, and write the number down before changing anything.
