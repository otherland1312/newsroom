#!/bin/bash
# The web pages: the start page, and the requirements in the folder requirements. Usage: docs/site/build.sh FOLDER   (needs uv)
set -euo pipefail
cd "$(dirname "$0")/../.."; out=$(realpath -m "$1")
docs/requirements/render.sh "$out/requirements" > /dev/null
mkdir -p "$out/img" "$out/fonts"
python3 docs/site/day.py < docs/site/index.html > "$out/index.html"
cp docs/img/{today-tiles,poster,room}.webp docs/site/share.png web/icon.svg "$out/img/"; cp web/fonts/tiles/* "$out/fonts/"
for l in $(grep -oE '(src|href)="[^"#]+"|url\([^)]+\)|content="https://[^"]+\.png"' "$out/index.html" | sed -E 's/^[a-z]+(="|\()//; s/[")]$//; s#^https://[^/]+\.github\.io/newsroom/##' | grep -v '^https:'); do      # every file that the page points to exists
  [ -e "$out/$l" ] || { echo "docs/site/index.html: $l does not exist"; exit 1; }
done
echo "$out/index.html"
