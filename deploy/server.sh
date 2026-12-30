#!/bin/bash
# @relation(R-ASK-7, R-ASK-14, R-BOX-4, R-HOST-6, R-HOST-8, scope=file)
# Runs on the server, in the folder of the newsroom.   up TAG | back | restore-test [file] | inbox | claude | model | status
set -euo pipefail
cd "$(dirname "$0")"
dc() { TAG=$(cat tag) docker compose --env-file private.env "$@"; }
healthy() { dc up -d --wait --wait-timeout 60 >/dev/null 2>&1 && curl -fsS -m 5 http://localhost:8770/health; }
level() { docker run --rm --entrypoint sh newsroom:$1 -c 'ls /app/backend/migrations/*.up.sql | wc -l'; }
back() {
  [ -s tag.before ] || { echo "There is no version before this one."; exit 1; }
  now=$(cat tag); old=$(cat tag.before)
  dc exec -T backup bash /backup.sh now
  dc stop app; dc run --rm -T app python -m newsroom.db "$(level "$old")"     # the newer version knows how to undo its own data format
  echo "$old" > tag; : > tag.before
  healthy && echo " back on $old (was $now)"
}
case ${1:-} in
up)
  first=0; [ -s tag ] || first=1
  if [ $first = 0 ]; then [ "$(cat tag)" = "$2" ] && { echo "$2 already runs"; healthy; exit; }; dc exec -T backup bash /backup.sh now; cp tag tag.before; fi
  echo "$2" > tag
  if [ $first = 1 ] && [ -d old-data ]; then dc up -d --wait db; dc run --rm -T -v "$PWD/old-data:/old:ro" app python -m newsroom.move /old; fi
  if healthy; then echo " running $2"; else dc logs --tail 30 app; [ $first = 0 ] && { echo "The new version does not start. Going back."; back; }; exit 1; fi
  docker images newsroom --format '{{.Tag}}' | tail -n +4 | while read -r t; do [ "$t" = "$(cat tag)" ] || [ "$t" = "$(cat tag.before 2>/dev/null)" ] || docker rmi newsroom:$t; done ;;
back) back ;;
restore-test)
  f=${2:-$(ls -t backups/*.dump | head -1)}; n=newsroom-restore-test
  docker run -d --rm --name $n --network none --tmpfs /var/lib/postgresql -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=newsroom postgres:18 >/dev/null; trap "docker stop -t 1 $n >/dev/null" EXIT
  for _ in $(seq 60); do docker exec $n pg_isready -q -h 127.0.0.1 -U newsroom && break; sleep 0.5; done
  docker exec -i $n pg_restore -U newsroom -d newsroom --exit-on-error < "$f"
  q="select 'items', count(*) from item union all select 'marked', count(*) from item_state union all select 'remarks', count(*) from remark union all select 'sources', count(*) from source union all select 'senders', count(*) from inbox_sender union all select 'marks fingerprint', hashtext(string_agg(item_key || star || done || hidden || queued || sent, ',' order by item_key)) from item_state"
  echo "backup $f"; docker exec $n psql -U newsroom -Atc "$q"; echo "now"; dc exec -T db psql -U newsroom -Atc "$q" ;;
inbox)
  echo "The newsroom only reads. It shows senders of newsletters, and reads the text only of those you choose."
  echo "Use an app password of your mail provider, not your main password."
  read -rp "IMAP server (for example imap.gmail.com): " h; read -rp "Mail address or user name: " u; read -rsp "App password (stays invisible): " p; echo
  (umask 077; printf %s "$p" > secrets/inbox_password.new); cat secrets/inbox_password.new > secrets/inbox_password; rm secrets/inbox_password.new; unset p
  sed -i '/^INBOX_\(HOST\|USER\)=/d' private.env; printf 'INBOX_HOST=%s\nINBOX_USER=%s\n' "$h" "$u" >> private.env
  dc up -d --force-recreate --wait app >/dev/null 2>&1
  dc exec -T app python -c "from newsroom.sources import inbox; inbox.connect().logout(); print('Connected. The newsletters appear on the page Sources in about a minute.')" 2>&1 | tail -1 ;;
claude)
  echo "Two ways:"
  echo "  1. Your Claude plan: run 'claude setup-token' on any machine and use the token it shows (starts with sk-ant-oat)."
  echo "  2. An API key from platform.claude.com, paid by use (starts with sk-ant-api)."
  echo "It is used for your questions and for posters. With a plan, posters for the list of the day are also prepared in advance: the page Posters changes that."
  if [ -t 0 ]; then read -rsp "Token or key (stays invisible): " p; echo; else read -r p; fi
  case $p in sk-ant-*) ;; *) echo "This does not look like a token or key. Nothing was changed."; exit 1 ;; esac
  printf %s "$p" > secrets/claude_key          # the same file, so that the running newsroom sees it
  if [[ $p != sk-ant-oat* && -t 0 ]]; then
    read -rp "Limit in dollars a month [20]: " l; [[ ${l:-20} =~ ^[0-9]+$ ]] || { echo "Not a number. The limit is 20."; l=; }
    sed -i '/^AI_LIMIT=/d' private.env; echo "AI_LIMIT=${l:-20}" >> private.env
  fi
  unset p; sed -i '/^AI_\(SERVICE\|URL\|MODEL\|NAME\|CONTEXT\|IMAGES\|PRICE\)=/d' private.env      # back from another model
  dc up -d --force-recreate --wait app >/dev/null 2>&1
  dc exec -T app python -m newsroom.ask 2>&1 | tail -1 | cut -c1-300 ;;
model)
  echo "Any model with a \"chat completions\" interface: Ollama, LM Studio, vLLM, OpenAI, Mistral, OpenRouter and others."
  echo "Your questions and the texts they need then go to this address, and no longer to Anthropic."
  echo "A program on this server itself, such as Ollama, has the address http://host.docker.internal:11434/v1"
  read -rp "Address, up to and with /v1: " u; [[ $u =~ ^https?://[^[:space:]]+$ ]] || { echo "This is not an address. Nothing was changed."; exit 1; }
  read -rp "Name of the model there: " m; [[ $m =~ ^[A-Za-z0-9._:/@-]+$ ]] || { echo "This is not a name. Nothing was changed."; exit 1; }
  read -rp "How many tokens it can take [100000]: " c; [[ ${c:-100000} =~ ^[0-9]+$ ]] || { echo "Not a number. Nothing was changed."; exit 1; }
  read -rp "Can it see pictures? y/N: " i; read -rp "Name on the page [$m]: " n; n=${n//[^A-Za-z0-9 ._:-]/}
  read -rsp "Key (stays invisible, empty when it needs none): " p; echo
  printf %s "$p" > secrets/claude_key; unset p
  sed -i '/^AI_\(SERVICE\|URL\|MODEL\|NAME\|CONTEXT\|IMAGES\|PRICE\)=/d' private.env
  printf 'AI_SERVICE=openai_compatible\nAI_URL=%s\nAI_MODEL=%s\nAI_NAME="%s"\nAI_CONTEXT=%s\nAI_IMAGES=%s\n' "$u" "$m" "${n:-$m}" "${c:-100000}" "$([[ $i == [yY]* ]] && echo 1 || echo 0)" >> private.env
  dc up -d --force-recreate --wait app >/dev/null 2>&1
  dc exec -T app python -m newsroom.ask 2>&1 | tail -1 | cut -c1-300 ;;
status) dc ps --format 'table {{.Service}}\t{{.Status}}'; curl -fsS http://localhost:8770/health; echo; ls -lh backups | tail -3; docker system df -v 2>/dev/null | grep -E '^newsroom_' ;;
*) sed -n 3p "$0"; exit 1 ;;
esac
