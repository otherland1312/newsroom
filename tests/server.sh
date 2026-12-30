#!/bin/bash
# Checks on the real server, after an update: address, doors, restart, backup. Takes about a minute. The newsroom is away for some seconds, as with an update.
# It makes one backup, reads it back into a test database that it throws away, and changes nothing else.
set -uo pipefail
cd "$(dirname "$0")/.."; host=${NEWSROOM_SERVER:-$(cat deploy/server.local)}; dir=${NEWSROOM_DIR:-ways/newsroom}; bad=0
ok() { if [ "$2" = 1 ]; then echo "pass $1"; else echo "FAIL $1 ${3:-}"; bad=1; fi; }
on() { ssh -o ConnectTimeout=10 "$host" "$@"; }
info=$(on "tailscale serve status --json; echo; echo ==; ip -4 -o addr show scope global | awk '{print \$4}' | cut -d/ -f1; echo ==; docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' newsroom-app-1 newsroom-db-1 newsroom-backup-1") || { echo "FAIL the server does not answer"; exit 1; }
name=$(grep -o '"[a-z0-9.-]*\.ts\.net:443"' <<<"$info" | head -1 | tr -d '"' | cut -d: -f1)
version=$(sed -n 's/^version = "\(.*\)"/\1/p' backend/pyproject.toml)
# @relation(R-HOST-2, scope=range_start)
ok "the private address answers over HTTPS, version $version" "$(curl -fsS -m 10 "https://$name/health" | grep -c "\"$version\"")"
# @relation(R-HOST-2, scope=range_end)
# @relation(R-HOST-3, scope=range_start)
ok "the address is not open to the internet" "$([ "$(grep -A9 AllowFunnel <<<"$info" | grep -c true)" = 0 ] && echo 1)"
ips=$(sed -n '/^==/,/^==/p' <<<"$info" | grep -E '^[0-9]+(\.[0-9]+){3}$' | grep -v '^172\.'); open=      # 172: the inner networks of Docker
for ip in $ips; do timeout 4 bash -c "exec 3<>/dev/tcp/$ip/8770" 2>/dev/null && open+=" $ip"; done
ok "no direct door at the $(wc -w <<<"$ips") addresses of the server" "$([ -n "$ips" ] && [ -z "$open" ] && echo 1)" "open:$open"
door=; for ip in $ips; do on "timeout 3 bash -c 'exec 3<>/dev/tcp/$ip/8770'" 2>/dev/null && door+=" $ip"; done      # asked on the server itself: no firewall or missing route can hide a door
ok "and none when asked from the server itself" "$([ -n "$ips" ] && [ -z "$door" ] && echo 1)" "open:$door"
# @relation(R-HOST-3, scope=range_end)
# @relation(R-HOST-1, scope=range_start)
ok "all three parts start again by themselves" "$(( $(grep -c '^unless-stopped$' <<<"$info") == 3 ))"
took=$(on 'a=$(docker inspect -f "{{.State.StartedAt}}" newsroom-app-1); docker exec newsroom-app-1 python -c "import os,signal; os.kill(1, signal.SIGTERM)"; s=$(date +%s%N)
  for _ in $(seq 120); do [ "$(docker inspect -f "{{.State.StartedAt}}" newsroom-app-1)" != "$a" ] && curl -fsS -m 2 -o /dev/null http://localhost:8770/health 2>/dev/null && { echo $((($(date +%s%N) - s) / 1000000)); exit; }; sleep 0.5; done; echo 999999')
ok "the stopped program is back within 30 seconds ($took ms)" "$((took < 30000))"
# @relation(R-HOST-1, scope=range_end)
# @relation(R-HOST-6, scope=range_start)
out=$(on "cd $dir && docker exec newsroom-backup-1 bash /backup.sh now >/dev/null && ./server.sh restore-test" 2>/dev/null)
a=$(sed -n '/^backup/,/^now/p' <<<"$out" | grep '|'); b=$(sed -n '/^now/,$p' <<<"$out" | grep '|')
ok "the backup, read back, is the same as the data now ($(tr '\n' ' ' <<<"$a"))" "$([ -n "$a" ] && [ "$a" = "$b" ] && echo 1)" "now: $b"
# @relation(R-HOST-6, scope=range_end)
exit $bad
