#!/bin/bash
# The quick checks, without a database or a browser: a few seconds. Usage: tests/check.sh
cd "$(dirname "$0")/.."; bad=0
say() { if "${@:2}" > /tmp/check.$$ 2>&1; then echo "ok    $1"; else echo "WRONG $1"; cat /tmp/check.$$; bad=1; fi; rm -f /tmp/check.$$; }
scripts() { for f in $(git ls-files '*.sh'); do bash -n "$f" || return 1; done; }
modules() { for f in web/js/*.js web/views/*.js tests/*.mjs demo/*.mjs; do node --check "$f" || return 1; done; }
version() {      # the same number in the program, in its lock file and at the top of the list of changes
  v=$(sed -n 's/^version = "\(.*\)"/\1/p' backend/pyproject.toml)
  head -1 web/changes.txt | grep -q "^$v, " || { echo "web/changes.txt does not start with $v"; return 1; }
  grep -A1 '^name = "newsroom"' backend/uv.lock | grep -q "\"$v\"" || { echo "backend/uv.lock is old: run uv lock"; return 1; }
}
links() {        # every file that a page of the documentation points to exists
  r=0; for p in README.md SECURITY.md docs/*.md docs/requirements/*.md backend/newsroom/*/README.md web/views/README.md; do
    for l in $(grep -oE '\]\([^)#: ]+' "$p" | cut -c3- | sort -u) $(grep -oE 'src="[^":]+"' "$p" | cut -d'"' -f2 | sort -u); do case $l in ../../actions/*|../../releases|../../security/*|http*) ;; *) [ -e "$(dirname "$p")/$l" ] || { echo "$p: $l does not exist"; r=1; } ;; esac; done; done; return $r
}
say "Python: names and syntax" uvx -q ruff@0.15.0 check --config backend/pyproject.toml backend tests demo skill
say "shell scripts" scripts
say "JavaScript" modules
say "version and list of changes" version
say "links in the documentation" links
say "requirements have code and tests" python3 tests/trace.py
exit $bad
