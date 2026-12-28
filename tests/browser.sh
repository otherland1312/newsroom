#!/bin/bash
# Browser test. Every view gets its own copy of the test database, its own server and browser, and all run at the same time.
# Usage: tests/browser.sh <picture folder> [view ...]     Needs the container newsroom-test-db with the demo items in the database "demo" (tests/all.sh makes both).
cd "$(dirname "$0")/../backend"; out=$(realpath -m "$1"); shift; mkdir -p "$out"
views=("$@"); [ $# = 0 ] && views=($(ls ../web/views/*.js | xargs -n1 basename -s .js) page phone)      # page: tests/page.mjs, the page as a whole
chrome=${CHROME:-$(ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | tail -1)}
pg() { docker exec newsroom-test-db "$@"; }
cores=$(nproc); export SLOW=${SLOW:-$((cores < 8 ? 4 : 1))}; most=${MOST:-$((cores < 8 ? 3 : 20))}      # a small computer: fewer browsers at once, and more patience
one() {
  v=$1; port=$2; db=browser_$v; prof=$(mktemp -d)
  .venv/bin/python ../tests/fake_claude.py $((port + 200)) & k=$!; echo test-key > "$prof/key"
  export NEWSROOM_AI_URL=http://127.0.0.1:$((port + 200)) NEWSROOM_AI_SECRET=$prof/key NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:55432/$db NEWSROOM_DEV=1 NEWSROOM_OFFLINE=1 NEWSROOM_EARS=${EARS:-$(realpath ../tests/fake_ears)} NEWSROOM_FETCH_EVERY=0 NEWSROOM_CACHE=${PICTURES:-$out/cache-$v}
  [ $v != page ] || export NEWSROOM_AI_NAME=Tiny      # there the name of another model is checked
  .venv/bin/python ../tests/seed_room.py
  .venv/bin/uvicorn newsroom.api:app --port $port --log-level warning > "$out/server-$v.log" 2>&1 & s=$!
  "$chrome" $CHROME_ARGS --use-fake-ui-for-media-stream --use-fake-device-for-media-stream ${VOICE:+--use-file-for-fake-audio-capture=$VOICE} --remote-debugging-port=$((port + 100)) --user-data-dir="$prof" about:blank > /dev/null 2>&1 & c=$!
  for _ in $(seq 80); do curl -s -o /dev/null http://localhost:$port/health && break; sleep 0.1; done
  script=browser.mjs; [ $v != phone ] || script=phone.mjs; [[ $v = page || $v = speed ]] && script=page.mjs
  timeout $((90 * SLOW)) node ../tests/$script http://localhost:$port http://127.0.0.1:$((port + 100)) "$out" $v > "$out/result-$v.txt" 2>&1; r=$?
  kill $s $c $k; wait $s $c $k 2>/dev/null; rm -rf "$prof"; pg dropdb -U newsroom --force $db
  return $r
}
for v in "${views[@]}"; do pg dropdb -U newsroom --if-exists --force browser_$v 2>/dev/null; pg createdb -U newsroom -T ${TEMPLATE:-demo} browser_$v || exit 1; done
n=${PORT:-8710}; pids=(); for v in "${views[@]}"; do while [ "$(jobs -rp | wc -l)" -ge "$most" ]; do sleep 0.3; done; one $v $n & pids+=($!); n=$((n + 1)); done
bad=0; for p in "${pids[@]}"; do wait $p || bad=1; done
for v in "${views[@]}"; do echo "== $v: $(grep -c ^pass "$out/result-$v.txt") passed, $(tail -1 "$out/result-$v.txt")"; grep -v ^pass "$out/result-$v.txt" | grep -v 'ALL PASS'; done
exit $bad
