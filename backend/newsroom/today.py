"""Read the stored items, fix the list of the day, and put the answer for the views together.

@relation(R-CORE-2, R-ARC-2, R-ARC-4, R-INT-5, scope=file)
"""
import datetime as dt
import hashlib

from . import choose, interests
from .db import pool

FLAGS = ("star", "done", "hidden", "queued", "sent", "more")      # star: saved. queued: saved by a page before 0.24, which had a list of its own for NotebookLM
MOST = 60      # picks on one day, also when the reader asks for more again and again
SHORT = 750      # characters of text in lists, the full text has its own address


def read(c):
    sources = {s["id"]: s for s in c.execute("select * from source where enabled")}
    items = {}
    for r in c.execute("""select i.first_seen, p.item_key, p.source_id, p.title, p.url, p.published, p.author, left(p.body, 6000) as body, p.image_url, p.data
            from place p join item i on i.key = p.item_key join source s on s.id = p.source_id where s.enabled"""):
        items.setdefault(r["item_key"], {"first_seen": r["first_seen"], "places": {}})["places"][r["source_id"]] = r
    state = {r["item_key"]: {f: r[f] for f in FLAGS} for r in c.execute("select * from item_state")}
    return sources, items, state


def chosen(c, day, built, state, rules, have=()):
    often = {r["item_key"] for r in c.execute("select item_key from edition where day < %s group by item_key having count(*) >= 2", [day])}
    skip = often | {k for k, v in state.items() if v["done"] or v["hidden"]}
    return choose.pick(built, rules["slots"], skip, rules["max_age"], rules["min_score"], rules["strong"], rules["picks"], have)


def longer(extra=0):
    """The reader wants more picks: the list of today keeps its items and gets new ones at the end. extra: so many more, only today. Returns how many came."""
    day, have, built, _, state, rules = edition()
    n = min(MOST, len(have) + extra) if extra else rules["picks"]
    if len(have) >= n:
        return 0
    rules = {**rules, "picks": n}
    with pool.connection() as c:
        more = [k for k in chosen(c, day, built, state, rules, set(have)) if k not in have]
        for n, k in enumerate(more):
            c.execute("insert into edition (day, position, item_key) values (%s,%s,%s) on conflict do nothing", [day, len(have) + n, k])
    return len(more)


def edition(day=None):
    """The list of the day. The first call of a day fixes it."""
    day = day or dt.date.today()
    with pool.connection() as c:
        rules = interests.rules(c)
        c.execute("select pg_advisory_xact_lock(7703)")
        sources, items, state = read(c)
        built = choose.build(items, state, rules, sources, day)

        def stored():
            return [r["item_key"] for r in c.execute("select item_key from edition where day = %s order by position", [day])]
        keys = stored()
        if not keys and built:
            for n, k in enumerate(chosen(c, day, built, state, rules)):
                c.execute("insert into edition (day, position, item_key) values (%s,%s,%s)", [day, n, k])
            keys = stored()
    return day, keys, built, sources, state, rules


def answer(day=None):
    from . import effort, poster, rooms
    day, today, built, sources, state, rules = edition(day)
    with pool.connection() as c:
        looked = {r["key"] for r in c.execute("select key from item where figures_at is not null")}      # before the figures: who is in here has all of them
        figures = {}
        for f in c.execute("select item_key, position, caption, width, height from figure order by item_key, position"):
            figures.setdefault(f.pop("item_key"), []).append(f)
        last = c.execute("select day from visit").fetchone()
        away, caught = 0, []
        if last and (day - last["day"]).days > 3:
            away = (day - last["day"]).days
            caught = choose.catch_up(built, last["day"].isoformat(), away, {k for k, v in state.items() if v["done"] or v["hidden"]}, rules)
        elif built:
            visited(c, day)
        updated = c.execute("select max(last_ok) as t from source").fetchone()["t"]
        fetching = c.execute("select exists (select 1 from pg_locks where locktype = 'advisory' and objid = 7702 and granted) as f").fetchone()["f"]
        talked = {r["item_key"] for r in c.execute("select distinct item_key from message")}
        signs = poster.signs(c)
        posters = {k for k, s in signs.items() if s["have"]}
    keep = talked | posters | set(today) | set(caught) | {k for k, v in state.items() if v["star"] or v["queued"] or v["more"] or v["hidden"]}
    out = []
    for i in built:
        if i["key"] in keep or i["age"] <= 30 or i["kind"] == "model":
            i = {k: v for k, v in i.items() if not k.startswith("_") and k != "age"}
            i["talked"] = i["key"] in talked
            i["poster"] = i["key"] in posters
            i["mark"] = hashlib.sha1(i["key"].encode()).hexdigest()[:8]
            i["figures"] = figures.get(i["key"], [])
            i["picture"] = bool(i["figures"]) or (i["picture"] and i["key"] not in looked)
            i["figures_known"] = i["key"] in looked
            i["more_text"] = len(i["body"]) > SHORT and i["kind"] not in ("hf", "arxiv")
            if i["more_text"]:
                i["body"] = i["body"][:SHORT].rsplit(" ", 1)[0] + " …"
            out.append(i)
    have = {i["key"] for i in out}
    with pool.connection() as c:      # what the reader keeps from a deep dive room
        kept = rooms.items(c, [k for k, v in state.items() if (v["star"] or v["queued"]) and k not in have])
    return {"kept": kept, "day": day.isoformat(), "today": today, "away_days": away, "catch_up": caught, "items": out,
            "state": {k: v for k, v in state.items() if any(v.values())}, "topics": list(rules["topics"]),
            "signs": signs, "poster_seconds": {k.split()[0]: v["seconds"] for k, v in effort.typical().items()},
            "updated": updated.isoformat() if updated else None, "fetching": fetching}


def visited(c, day):
    c.execute("insert into visit (day) values (%s) on conflict (only_row) do update set day = excluded.day where visit.day <> excluded.day", [day])
