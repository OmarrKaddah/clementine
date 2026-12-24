# Helping out

The most useful things, in order:

1. **Try it on a portal and say where it stopped.** Copy the problem report from Settings, About. Leave out anything personal.
2. **Add a visa.** One JSON file, explained in [docs/packs.md](docs/packs.md). Every rule and fee needs an official source.
3. **Fix a form it reads wrongly.** Add a small copy of the page to `tests/realpages.test.ts` first, with made-up details, then make it pass.

## Set up

You need Node 22 or newer.

```bash
npm install
npm run setup     # downloads Chromium for the tests
npm run demo      # a made-up traveller and a made-up country
npm run check     # types and tests
```

`npm run bench:portals` fills random made-up portals. It must stay at zero wrong values.

## Rules that do not bend

- It never solves a check that you are a person, hides that it is automated, or gets round a site that refuses it.
- It never types a password or card number, and never ticks a legal declaration.
- It never invents a booking or a document.
- Tests and pictures use made-up people only.
- Contributors who have worked at Veeza, or have seen anything private from it, should not work on the form matching. See [docs/spec.md](docs/spec.md).

By sending a change you agree that it is published under the project's licence.
