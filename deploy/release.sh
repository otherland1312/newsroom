#!/bin/bash
# @relation(R-QUA-4, R-QUA-7, scope=file)
# A new version: checks, all tests, install on the server, commit, push, and the tag that makes the release on GitHub.
# deploy/release.sh "R-POST-9, R-POST-10: what is new, in one line"      first the requirements that it is about, or "Docs:" when it is about none. The version is only in the tag.
# Before: the new number in backend/pyproject.toml, "uv lock", and its text at the top of web/changes.txt. Without a new number it only commits and pushes: for documentation.
set -euo pipefail
cd "$(dirname "$0")/.."; tag=v$(sed -n 's/^version = "\(.*\)"/\1/p' backend/pyproject.toml); words=.git/info/private-words      # one pattern a line: names that must never be in the repository
[ -n "${1:-}" ] || { sed -n 4,5p "$0"; exit 1; }
ids=${1%%:*}      # what stands before the first colon
if [ "$ids" != Docs ]; then
  [[ "$1" =~ ^R-[A-Z]+-[0-9]+(,\ R-[A-Z]+-[0-9]+)*:\ . ]] || { echo "the text must begin with requirements, for example \"R-POST-10: ...\", or with \"Docs: \""; exit 1; }
  for r in ${ids//,/}; do grep -qx "UID: $r" docs/requirements/newsroom.sdoc || { echo "$r is not in the requirements"; exit 1; }; done
fi
[ "$(git branch --show-current)" = main ] || { echo "not on main"; exit 1; }
git fetch -q origin main --tags; git merge-base --is-ancestor origin/main HEAD || { echo "GitHub has newer changes: git pull first"; exit 1; }
[ -s "$words" ] || { echo "$words is missing: one pattern a line, or a line with only a dash when there is none"; exit 1; }
tests/check.sh
git add -A
all=$(paste -sd'|' "$words")
# the address of the repository and of its pages may have the name of the account
if git grep --cached -nIiE "$all" | sed -E 's#(github\.com|github/v/release)/[a-z0-9]+/newsroom##g; s#https://[a-z0-9]+\.github\.io/newsroom/##g' | grep -iE "$all" && [ "$all" != - ]; then echo "PRIVATE WORDS, nothing was sent"; exit 1; fi
new=1; if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then new=0; fi
if [ $new = 1 ]; then deploy/deploy.sh test
elif ! git diff --cached --quiet -- backend web deploy/Dockerfile; then echo "the program changed, but $tag exists: give it a new number"; exit 1; fi
git diff --cached --quiet || git commit -qm "$1"
git push -q origin main
if [ $new = 1 ]; then git tag -a "$tag" -m "$1"; git push -q origin "$tag"; echo "$tag: GitHub tests it and makes the release"; fi
git log -1 --format='%h %an %s'; git status -sb | head -3
