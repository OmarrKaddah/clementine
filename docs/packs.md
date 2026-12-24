# Add a visa

A pack is one JSON file in `packs/`. It is checked when Clementine starts, and a mistake is reported with the exact field.

| Field | Meaning |
|---|---|
| `id`, `name`, `summary` | What people see |
| `checkedOn` | The date you last compared the rules with the official source |
| `covers` | ISO 3166 alpha-3 country codes |
| `fee` | Wording and an official link |
| `portals` | Official addresses. The first is used if the person leaves the box empty |
| `documents` | `type`, `required` or `advised`, and why it is wanted |
| `facts` | Details to ask for before a run. Keys are in `src/domain/facts.ts` |
| `rules` | Checks to run. Give each a `source` |

Available rules: `passport-valid-after`, `passport-issued-within`, `apply-window`, `max-stay`, `insurance-minimum`, `insurance-covers-trip`, `stay-covers-trip`, `names-match`, `photo-size`.

Start from `packs/schengen.json`. Pull requests need an official source for every rule and fee: a government or consulate page, not a blog.
