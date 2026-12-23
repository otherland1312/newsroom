#!/bin/bash
# Try the newsroom with invented items: demo/run.sh [file with a Claude token or key]     Needs Docker and uv. Stop with Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/../backend"; port=${PORT:-8780}; dbport=${DBPORT:-55433}; name=newsroom-demo-db; tmp=$(mktemp -d)
echo sk-ant-oat-demo > "$tmp/key"      # shows the sample conversations. New questions need a real token or key.
docker run -d --rm --name $name -p 127.0.0.1:$dbport:5432 --tmpfs /var/lib/postgresql -e POSTGRES_USER=newsroom -e POSTGRES_PASSWORD=newsroom postgres:18 >/dev/null
app=; trap '[ -z "$app" ] || { kill $app; wait $app; } 2>/dev/null || true; docker stop -t 1 $name >/dev/null; rm -rf "$tmp"' EXIT; trap 'exit 0' INT TERM
for _ in $(seq 120); do docker exec $name pg_isready -q -h 127.0.0.1 -U newsroom && break; sleep 0.5; done
export NEWSROOM_DATABASE=postgresql://newsroom:newsroom@127.0.0.1:$dbport/newsroom NEWSROOM_CACHE=$tmp/pictures NEWSROOM_AI_SECRET=${1:-$tmp/key} NEWSROOM_DEV=1 NEWSROOM_OFFLINE=1 NEWSROOM_FETCH_EVERY=0
uv sync -q --frozen
.venv/bin/python ../demo/seed.py
echo "Open http://localhost:$port"
.venv/bin/uvicorn newsroom.api:app --port "$port" --log-level warning & app=$!
wait $app
