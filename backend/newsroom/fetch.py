"""Collect from all sources and store. A source that fails keeps its items.

@relation(R-CORE-1, R-CORE-5, R-ARC-6, R-BOX-2, R-HOST-7, R-HOST-9, scope=file)
"""
import datetime as dt
import logging
import re
import shutil
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from . import interests, settings, topics
from .db import pool
from .sources import adapters, own_sources, inbox
from .text import item_key

log = logging.getLogger("newsroom.fetch")
LOCK = 7702


def seed():
    """Add the first sources once, and those that a new adapter brings. Later changes by the reader win."""
    with pool.connection() as c:
        if not c.execute("select 1 from source limit 1").fetchone():
            for s in settings.first_sources():
                c.execute("insert into source (id, name, kind, tier, url, site, config) values (%s,%s,%s,%s,%s,%s,%s)",
                          [s["id"], s["name"], s["kind"], s["tier"], s["url"], s["site"], Jsonb(s["config"])])
        for s in own_sources():
            c.execute("insert into source (id, name, kind, tier, url, site, config) values (%s,%s,%s,%s,%s,%s,%s) on conflict do nothing",
                      [s["id"], s["name"], s["kind"], s.get("tier", 2), s.get("url", ""), s.get("site", ""), Jsonb(s.get("config", {}))])
        interests.seed(c)


def store(c, source, found):
    """Write what one source delivered. Returns the number of items that count."""
    oldest = (dt.date.today() - dt.timedelta(days=settings.KEEP_DAYS)).isoformat()
    n = 0
    for p in found:
        if p["published"] < oldest and source["kind"] != "model":
            n += not p.get("weak")
            continue
        key = p.get("key") or item_key(p["url"])
        if p.get("weak"):
            if not c.execute("select 1 from place where item_key = %s and source_id <> %s", [key, source["id"]]).fetchone():
                continue
        else:
            n += 1
        c.execute("insert into item (key) values (%s) on conflict do nothing", [key])
        c.execute("""insert into place (item_key, source_id, title, url, published, author, body, image_url, data)
            values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
            on conflict (item_key, source_id) do update set title = excluded.title, url = excluded.url, published = excluded.published,
              author = excluded.author, body = excluded.body, image_url = excluded.image_url, data = excluded.data
            where (place.title, place.url, place.body, place.data, place.image_url) is distinct from
              (excluded.title, excluded.url, excluded.body, excluded.data, excluded.image_url)""",
                  [key, source["id"], p["title"], p["url"], p["published"], p.get("author") or "", p.get("body") or "", p.get("image_url"), Jsonb(p.get("data") or {})])
    return n


def look_for_newsletters(c, rules, box=None):
    """Update the list of newsletter senders, so that the reader can choose."""
    own = box is None
    box = box or inbox.connect()
    try:
        seen = {}
        for m in inbox.scan(box):
            seen.setdefault(m["address"], []).append(m)
    finally:
        if own:
            box.logout()
    topics = [re.compile(r, re.I) for r in rules["topics"].values()] + [re.compile(rules["inbox_words"], re.I)]
    for address, ms in seen.items():
        last = max(ms, key=lambda m: m["published"])
        hits = sum(any(t.search(m["subject"] + " " + m["name"]) for t in topics) for m in ms)
        c.execute("""insert into inbox_sender (address, name, last_subject, mails, matches, last_mail) values (%s,%s,%s,%s,%s,%s)
            on conflict (address) do update set name = excluded.name, last_subject = excluded.last_subject, mails = excluded.mails,
              matches = excluded.matches, last_mail = excluded.last_mail""", [address, last["name"], last["subject"], len(ms), hits, last["published"]])


def fetch_all(only=None):
    """True if this call did the work, False if another fetch is running."""
    get = adapters()
    with pool.connection() as c:
        rules = interests.rules(c)
    with psycopg.connect(settings.DATABASE, autocommit=True, row_factory=dict_row) as guard:   # its own connection holds the lock
        if not guard.execute("select pg_try_advisory_lock(%s) as ok", [LOCK]).fetchone()["ok"]:
            return False
        try:
            sources = [s for s in guard.execute("select * from source where enabled order by id").fetchall() if only is None or s["id"] == only]

            def one(s):
                try:
                    return s, get[s["kind"]](s, rules), None
                except Exception as ex:
                    return s, [], f"{type(ex).__name__}: {ex}"[:200]
            with ThreadPoolExecutor(8) as threads:
                answers = list(threads.map(one, [s for s in sources if s["kind"] != "newsletter"]))
            answers += [one(s) for s in sources if s["kind"] == "newsletter"]   # one mailbox, one after the other
            answers.sort(key=lambda a: a[0]["kind"] == "hn")   # last, so that a discussion can join an item from another source
            for s, found, error in answers:
                try:
                    with pool.connection() as c:
                        n = store(c, s, found) if error is None else 0
                except Exception as ex:
                    error = f"{type(ex).__name__}: {ex}"[:200]
                with pool.connection() as c:
                    if error is None:
                        c.execute("update source set last_try = now(), last_ok = now(), last_error = null, last_count = %s where id = %s", [n, s["id"]])
                    else:
                        log.warning("%s: %s", s["id"], error)
                        c.execute("update source set last_try = now(), last_error = %s where id = %s", [error, s["id"]])
            if only is None and inbox.ready():
                try:
                    with pool.connection() as c:
                        look_for_newsletters(c, rules)
                except Exception as ex:
                    log.warning("inbox: %s", type(ex).__name__)
            with pool.connection() as c:
                c.execute("""delete from item i where first_seen < current_date - %s
                    and not exists (select 1 from item_state s where s.item_key = i.key and (s.star or s.queued or s.more or s.hidden))
                    and not exists (select 1 from message m where m.item_key = i.key)
                    and not exists (select 1 from poster p where p.item_key = i.key and p.html <> '')
                    and not exists (select 1 from room_item r where r.item_key = i.key) and key not like 'room:%%'""", [settings.KEEP_DAYS])
                c.execute("""select pg_notify('newsroom', '{"table": "items"}')""")
            return True
        finally:
            guard.execute("select pg_advisory_unlock(%s)", [LOCK])


def tell(title, text):
    if settings.NTFY:
        try:
            urllib.request.urlopen(urllib.request.Request(settings.NTFY, data=text.encode(), headers={"Title": title}), timeout=10).close()
        except Exception as ex:
            log.warning("ntfy: %s", ex)


def fresh_headlines():
    """Before the sources: the AI news of the day is made from the headlines (R-CORE-12)."""
    try:
        if topics.due():
            topics.fetch()
    except Exception:
        log.exception("headlines")


def loop(stop: threading.Event):
    """Fetch when it is due, fix the list of the day, and say once when something is wrong for a day."""
    from . import figures, prepare
    from .today import edition
    told = False
    while not stop.is_set():
        try:
            fresh_headlines()
            with pool.connection() as c:
                s = c.execute("select extract(epoch from now() - max(last_try)) as tried, extract(epoch from now() - max(last_ok)) as ok from source").fetchone()
            if s["tried"] is None or s["tried"] > settings.FETCH_EVERY:
                fetch_all()
            edition()
            if not settings.OFFLINE:
                prepare.start()      # only what is missing
            figures.look_all()
            free = shutil.disk_usage(settings.CACHE.parent if settings.CACHE.parent.exists() else "/").free
            wrong = "No source has answered for 24 hours." if s["ok"] and s["ok"] > 86400 else \
                f"Only {free / 1e9:.1f} GB free on the disk." if free < settings.DISK_WARN else ""
            if wrong and not told:
                tell("Newsroom needs attention", wrong)
            told = bool(wrong)
        except Exception:
            log.exception("fetch loop")
        stop.wait(600)


if __name__ == "__main__":
    pool.open()
    t = time.time()
    seed()
    fetch_all()
    with pool.connection() as c:
        for s in c.execute("select * from source where enabled order by last_error nulls last, kind, name"):
            print(f"{'FAIL' if s['last_error'] else 'ok  '} {s['last_count']:4} {s['kind']:10} {s['name']} {s['last_error'] or ''}")
    print(f"{time.time() - t:.0f} s")
    pool.close()
