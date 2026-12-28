#!/bin/bash
# All tests, side by side, on a throwaway database with the invented items of the demo. Usage: tests/all.sh [picture folder]
cd "$(dirname "$0")/.."; out=${1:-$(mktemp -d)}; mkdir -p "$out"
export PICTURES=${PICTURES:-$HOME/.cache/newsroom-test}; mkdir -p "$PICTURES"      # the pictures of the test items, because the browser tests run without internet
if ! docker exec newsroom-test-db true 2>/dev/null; then
  docker run -d --rm --name newsroom-test-db -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql -e POSTGRES_USER=newsroom -e POSTGRES_PASSWORD=newsroom postgres:18 >/dev/null
  for _ in $(seq 60); do docker exec newsroom-test-db pg_isready -q -h 127.0.0.1 -U newsroom && break; sleep 0.5; done
fi
(cd backend && uv sync -q --frozen)
docker exec newsroom-test-db dropdb -U newsroom --if-exists --force demo 2>/dev/null; docker exec newsroom-test-db createdb -U newsroom demo
(cd backend && NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:55432/demo NEWSROOM_CACHE=$PICTURES NEWSROOM_OFFLINE=1 .venv/bin/python ../demo/seed.py) || exit 1
python3 tests/trace.py || exit 1      # does each requirement have a test?
some="../tests/test_system.py ../tests/test_poster.py ../tests/test_sources.py ../tests/test_rooms.py ../tests/test_topics.py ../tests/test_figures.py"      # two groups, each with its own database
docker exec newsroom-test-db createdb -U newsroom newsroom2 2>/dev/null
background() { n=$1; shift; (cd backend && NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:55432/newsroom$n .venv/bin/python -m pytest -q "$@" > "$out/pytest$n.txt" 2>&1; r=$?; tail -1 "$out/pytest$n.txt"; exit $r); }
background "" $(printf -- '--ignore=%s ' $some) & a=$!
background 2 $some & c=$!
bad=0; small() { [ "$(nproc)" -lt 8 ]; }      # a small computer does one after the other
if small; then wait $a || bad=1; wait $c || bad=1; fi
tests/browser.sh "$out" & b=$!
if ! small; then wait $a || bad=1; wait $c || bad=1; fi; wait $b || bad=1
tests/browser.sh "$out" speed || bad=1      # alone, so that it measures the page
[ $bad = 0 ] && echo "All tests pass." || echo "TESTS FAILED, see $out"; exit $bad
