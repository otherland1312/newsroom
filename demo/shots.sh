#!/bin/bash
# Takes the screenshots for the README from the running demo: demo/shots.sh     Needs a headless Chromium (CHROME=path) and node.
set -euo pipefail
cd "$(dirname "$0")/.."; out=$(mktemp -d); prof=$(mktemp -d)
chrome=${CHROME:-$(ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | tail -1)}
"$chrome" --remote-debugging-port=9377 --hide-scrollbars --user-data-dir="$prof" about:blank >/dev/null 2>&1 & c=$!
trap 'kill $c; wait $c 2>/dev/null || true; rm -rf "$out" "$prof"' EXIT
node demo/shots.mjs "http://localhost:${PORT:-8780}" http://127.0.0.1:9377 "$out"
mkdir -p docs/img
backend/.venv/bin/python -c "
import sys, pathlib
from PIL import Image
for p in pathlib.Path(sys.argv[1]).glob('*.png'):
    Image.open(p).convert('RGB').save(f'docs/img/{p.stem}.webp', 'WEBP', quality=88, method=6)" "$out"
ls -s docs/img
