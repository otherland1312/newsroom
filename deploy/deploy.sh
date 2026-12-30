#!/bin/bash
# @relation(R-HOST-8, scope=file)
# Install or update the newsroom on the server: backup, new version, health check. Goes back by itself if the new version does not start.
# deploy/deploy.sh          install or update
# deploy/deploy.sh test     the same, but run all tests first (needs Docker, uv, Node and a headless Chromium here)
# deploy/deploy.sh back     go back one version
set -euo pipefail
cd "$(dirname "$0")/.."; host=${NEWSROOM_SERVER:-$(cat deploy/server.local)}; dir=${NEWSROOM_DIR:-ways/newsroom}      # server.local: the SSH name of your server, one line, not in the repository
[ "${1:-}" = back ] && exec ssh "$host" "$dir/server.sh back"
[ "${1:-}" != test ] || tests/all.sh
tag=$(sed -n 's/^version = "\(.*\)"/\1/p' backend/pyproject.toml)-$(find backend web deploy/Dockerfile -type f -not -path '*/.venv/*' -not -path '*__pycache__*' -not -path '*.pytest_cache*' | sort | xargs sha256sum | sha256sum | cut -c1-8)
ssh "$host" "mkdir -p $dir/build $dir/backups $dir/secrets && chmod 700 $dir/secrets $dir/backups && touch $dir/secrets/inbox_password $dir/secrets/claude_key && chmod 600 $dir/secrets/*"
rsync -a --delete --exclude .venv --exclude __pycache__ --exclude .pytest_cache backend web deploy "$host:$dir/build/"
rsync -a deploy/compose.yaml deploy/server.sh deploy/backup.sh "$host:$dir/"
ssh "$host" "cd $dir && docker build -q -t newsroom:$tag -f build/deploy/Dockerfile build >/dev/null && ./server.sh up $tag"
