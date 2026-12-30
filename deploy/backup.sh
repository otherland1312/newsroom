#!/bin/bash
# @relation(R-HOST-6, scope=file)
# Runs in the backup container. One backup a day, kept for 35 days. "backup.sh now" makes one at once.
set -u
make() { f=/backups/newsroom-$1.dump; pg_dump -Fc -f "$f.part" && mv "$f.part" "$f" && echo "$f"; }
[ "$1" = now ] && { make "$(date +%F-%H%M%S)"; exit; }
while :; do
  d=$(date +%F); [ -e /backups/newsroom-$d.dump ] || make $d
  find /backups -name 'newsroom-*.dump' -mtime +35 -delete
  sleep 1800
done
