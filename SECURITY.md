# Security

Clementine holds passports and bank statements, so please report a weakness privately: on GitHub, open the **Security** tab and press **Report a vulnerability**. Do not open a public issue. You should hear back within a week.

Only the latest version gets fixes.

## What it protects against

- **Other websites.** The app listens on your computer only. Every call needs a key that is set with the page, and calls from other sites are refused.
- **Hostile pages.** Text on a portal is data. A model may only choose from a fixed list of facts or moves, and code decides whether a move is allowed. Your details are typed only on addresses you approved.
- **A copied file.** Records are encrypted with AES-256-GCM. With a passphrase, the key is never stored.
- **A swapped model.** The free model must match a checksum that is part of Clementine.
- **The add-on.** It can list your applications, fill a page and drive tabs it opened. It cannot reach documents, settings or signatures.

## What it does not protect against

- Someone who can use your computer account while the file is open.
- A copied data folder when no passphrase is set, because the key is in the same folder.
- The built-in browser's profile, which holds portal sign-ins and is not encrypted. Sign out of all portals in Settings when you are done.
