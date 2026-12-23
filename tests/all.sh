#!/bin/bash
# All tests, side by side, on a throwaway database. Usage: tests/all.sh [picture folder]
cd "$(dirname "$0")/.."; out=${1:-$(mktemp -d)}
export PICTURES=${PICTURES:-$HOME/.cache/newsroom-test}; mkdir -p "$PICTURES"      # the pictures of the test items, because the browser tests run without internet
if ! docker exec newsroom-test-db true 2>/dev/null; then
  docker run -d --rm --name newsroom-test-db -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql -e POSTGRES_USER=newsroom -e POSTGRES_PASSWORD=newsroom postgres:18 >/dev/null
  for _ in $(seq 60); do docker exec newsroom-test-db pg_isready -q -h 127.0.0.1 -U newsroom && break; sleep 0.5; done
fi
(cd backend && uv sync -q --frozen)
if ! docker exec newsroom-test-db psql -U newsroom -d live -Atc 'select 1 from item limit 1' 2>/dev/null | grep -q 1; then
  docker exec newsroom-test-db createdb -U newsroom live 2>/dev/null
  (cd backend && export NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:55432/live && .venv/bin/python -m newsroom.db && .venv/bin/python -m newsroom.fetch | tail -1
    NEWSROOM_CACHE=$PICTURES .venv/bin/python -c "
from newsroom import db, figures
db.pool.open()
with db.pool.connection() as c: keys = [r['item_key'] for r in c.execute('select item_key from edition order by position')]
for i in figures.due(keys): figures.look(i)
db.pool.close()")
fi
if ! docker exec newsroom-test-db psql -U newsroom -d live -Atc 'select 1 from headline limit 1' 2>/dev/null | grep -q 1; then
  (cd backend && export NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:55432/live && .venv/bin/python -m newsroom.db && .venv/bin/python -c "
from newsroom import db, topics
db.pool.open(); topics.fetch(); db.pool.close()")
fi
(cd backend && .venv/bin/python -m pytest -q > "$out/pytest.txt" 2>&1; r=$?; tail -1 "$out/pytest.txt"; exit $r) & a=$!
tests/browser.sh "$out" & b=$!
bad=0; wait $a || bad=1; wait $b || bad=1
[ $bad = 0 ] && echo "All tests pass." || echo "TESTS FAILED, see $out"; exit $bad
