#!/bin/sh
# Double-click this file on a Mac, or run it on Linux. The first start installs what Clementine needs into this folder.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "Clementine needs Node.js 22 or newer. Get it from https://nodejs.org, then open this file again."
  printf "Press Enter to close. "; read -r _; exit 1
fi
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then echo "Setting up. This happens once and takes a few minutes."; npm ci --no-fund --no-audit || exit 1; fi
if [ -z "$CLEMENTINE_CHROMIUM" ]; then npx playwright install chromium || echo "Could not download the browser. Clementine will use Chrome or Edge if you have one."; fi
npm run build:web --silent || exit 1
exec node bin/clementine.js --open "$@"
