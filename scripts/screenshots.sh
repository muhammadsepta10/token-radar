#!/bin/sh
# Retake the three dossier screenshots from dashboard/index.html in headless Chrome.
# The gate takes a long side of at most 1440 and a short side of at least 800, so the page is shot at 1440x900.
# Run from the repository root after `node main.ts --input <snapshot.json> --output out && cp out/data.js data.js`.
set -eu
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
shoot() {
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --window-size=1440,900 \
    --virtual-time-budget=3000 --screenshot="$ROOT/screenshots/$1" "file://$ROOT/dashboard/index.html?$2" 2>/dev/null
}
mkdir -p "$ROOT/screenshots"
shoot 01-board.png "view=board"
shoot 02-detail.png "view=detail&id=usdd"
shoot 03-filtered.png "view=board&filter=cat%3ABasis%20Trading%2Ccat%3AYield%2Ccat%3AYield%20Aggregator&sort=priority"
ls -l "$ROOT/screenshots"
