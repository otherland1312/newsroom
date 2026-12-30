"""The page Hot topics (R-TOP): collect headlines and trend lists, and count.

@relation(R-TOP-1, R-TOP-2, R-TOP-4, R-TOP-5, scope=file)
"""
import collections
import datetime as dt
import json
import logging
import re
import threading
import urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

from . import drift, settings, web_get
from .db import pool
from .sources import feed
from .text import plain

log = logging.getLogger("newsroom.topics")
EVERY = 3600
DAYS = 7
SKIP = re.compile(r"^(\d+ of the best|the best|best |current price of|latest .* news and analysis|watch:|live:|photos:|quiz|crossword)|horoscope|wordle|connections hints|promo code|coupon", re.I)
_busy = threading.Lock()


def config():
    return json.loads((settings.ROOT / "config" / "topics.json").read_text())


# ---------- lists of social media: raw answer -> [(name, note, url, volume)] ----------

class XList(HTMLParser):
    """The newest list on trends24.in: the first list of the page."""
    def __init__(self):
        super().__init__()
        self.out, self.on, self.over, self.link = [], False, False, False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "ol" and not self.out:
            self.on = "trend-card__list" in (a.get("class") or "")
        if self.on and tag == "a":
            self.link = True
            self.out.append(["", "", "", None])
        if self.on and tag == "span" and (a.get("data-count") or "").isdigit() and self.out:
            self.out[-1][3] = int(a["data-count"])

    def handle_endtag(self, tag):
        if tag == "ol":
            self.on = False
        if tag == "a":
            self.link = False

    def handle_data(self, data):
        if self.on and self.link:
            self.out[-1][0] += data


def x(raw):
    p = XList()
    p.feed(raw.decode("utf-8", "replace"))
    return [(n.strip(), "", "https://x.com/search?q=" + urllib.parse.quote(n.strip()), v) for n, _, _, v in p.out if n.strip()][:20]


def bluesky(raw):
    return [(t["displayName"], t.get("description") or "", urllib.parse.urljoin("https://bsky.app", t["link"]), t.get("postCount")) for t in json.loads(raw)["trends"]][:15]


def mastodon(raw):
    return [(t["title"], t.get("provider_name") or "", t["url"], int((t.get("history") or [{}])[0].get("accounts") or 0)) for t in json.loads(raw)][:12]


def hn(raw):
    return [(t["title"], "", "https://news.ycombinator.com/item?id=" + t["objectID"], t.get("points")) for t in sorted(json.loads(raw)["hits"], key=lambda t: -(t.get("points") or 0))][:12]


def google(raw):
    if b"<!ENTITY" in raw[:20000]:
        raise ValueError("feed declares entities")
    out = []
    for i in ET.fromstring(raw).iter("item"):
        def t(n, i=i):
            return next((e.text or "" for e in i.iter() if isinstance(e.tag, str) and e.tag.rsplit("}", 1)[-1] == n), "")
        many = re.sub(r"\D", "", t("approx_traffic"))
        out.append((t("title"), plain(t("news_item_title"), 200), "https://www.google.com/search?q=" + urllib.parse.quote(t("title")), int(many) if many else None))
    return out[:15]


READ = {"x": x, "bluesky": bluesky, "mastodon": mastodon, "hn": hn, "google": google}


# ---------- collect ----------

def due():
    with pool.connection() as c:
        r = c.execute("select extract(epoch from now() - max(last_try)) as s from topic_source").fetchone()
    return r["s"] is None or r["s"] > EVERY


def fetch():
    """Load everything. A source that fails keeps what it had."""
    if not _busy.acquire(blocking=False):
        return False
    try:
        conf, today = config(), dt.date.today()
        jobs = [("feed", o[3], o) for o in conf["outlets"]] + [("trend", t[0], t) for t in conf["trends"]]

        def one(job):
            what, _, s = job
            try:
                raw = web_get.get(s[3], timeout=20)
                found = feed.parse(raw) if what == "feed" else READ[s[2]](raw)
                return job, found, None if found else "the answer is empty"
            except Exception as ex:
                return job, [], f"{type(ex).__name__}: {ex}"[:200]
        with ThreadPoolExecutor(10) as threads:
            answers = list(threads.map(one, jobs))
        with pool.connection() as c:
            for (what, key, s), found, error in answers:
                c.execute("""insert into topic_source (id, last_try, last_ok, last_error) values (%s, now(), case when %s::text is null then now() end, %s)
                    on conflict (id) do update set last_try = now(), last_ok = coalesce(excluded.last_ok, topic_source.last_ok), last_error = excluded.last_error""", [key, error, error])
                if error:
                    log.warning("%s: %s", key, error)
                elif what == "feed":
                    for p in found:
                        day = min(dt.date.fromisoformat(p["published"]), today)
                        if (today - day).days < conf["keep_days"] and not SKIP.search(p["title"]):
                            c.execute("""insert into headline (url, outlet, country, grp, title, body, published) values (%s,%s,%s,%s,%s,%s,%s)
                                on conflict (url) do update set title = excluded.title where headline.title <> excluded.title""",
                                      [p["url"], s[0], s[1], s[2], p["title"], p["body"][:300], day])
                else:
                    c.execute("delete from trend where source = %s", [key])
                    for n, (name, note, url, volume) in enumerate(found):
                        c.execute("insert into trend values (%s,%s,%s,%s,%s,%s)", [key, n, plain(name, 300), plain(note, 400), url if url.startswith(("https://", "http://")) else "", volume])
            c.execute("delete from headline where published < %s", [today - dt.timedelta(days=conf["keep_days"])])
            c.execute("""select pg_notify('newsroom', '{"table": "topics"}')""")
        return True
    finally:
        _busy.release()


# ---------- count ----------

def names(heads, today):
    """Names in the headlines: in how many outlets now, and is that more or less than in the days before?"""
    big, all_, form = collections.Counter(), collections.Counter(), collections.defaultdict(collections.Counter)
    where, active = collections.defaultdict(lambda: collections.defaultdict(set)), collections.defaultdict(set)
    for h in heads:
        age = (today - h["published"]).days
        slot = 0 if age <= 1 else age
        active[slot].add(h["outlet"])
        parts = re.findall(r"[^\W_][\w'’&.-]*", h["title"])
        title_case = sum(p[0].isupper() for p in parts) > len(parts) * .6
        for n, p in enumerate(parts):
            for w in drift.words(p):
                where[w][slot].add(h["outlet"])
                if n and not title_case:
                    all_[w] += 1
                    big[w] += p[0].isupper()
                shown = re.sub(r"['’]s?$", "", p).rstrip(".")
                if shown.lower() == w:
                    form[w][shown] += 1
    before = [d for d in active if d and len(active[d]) >= 12]
    out = []
    for w, slots in where.items():
        if len(slots[0]) < 5 or all_[w] < 3 or big[w] < all_[w] * .8:
            continue
        share, change = len(slots[0]) / len(active[0]), None
        if len(before) >= 3:
            old = sum(len(slots[d]) / len(active[d]) for d in before) / len(before)
            change = "new" if old < .01 else "more" if share > 2 * old and len(slots[0]) >= 6 else "less" if share < .8 * old else None      # one slot holds two days, so a bit more is normal
        shown = form[w].most_common(1)[0][0] if form[w] else w.title()
        out.append({"name": shown if any(x.isupper() for x in shown) else shown.title(), "outlets": len(slots[0]), "change": change})
    return sorted(out, key=lambda n: -n["outlets"])[:18]


def headlines(c):
    return c.execute("select outlet, country, grp, title, url, body, published from headline order by published desc, url").fetchall()


def answer():
    today, conf = dt.date.today(), config()
    with pool.connection() as c:
        heads = headlines(c)
        trends = collections.defaultdict(list)
        for t in c.execute("select * from trend order by source, position"):
            trends[t["source"]].append({k: t[k] for k in ("name", "note", "url", "volume")})
        state = {s["id"]: s for s in c.execute("select * from topic_source")}
    now = [h for h in heads if (today - h["published"]).days <= 1]
    old = [(h, set(drift.words(h["title"]))) for h in heads if (today - h["published"]).days < DAYS]
    groups = {g: [] for g in conf["groups"]}
    for s in drift.stories(now, least=3):
        if len(groups[s["grp"]]) >= 10:
            continue
        key, days = set(s["words"][:4]), [set() for _ in range(DAYS)]
        for h, ws in old:
            if len(key & ws) >= 2:
                days[(today - h["published"]).days].add(h["outlet"])
        groups[s["grp"]].append({"title": s["title"], "outlets": s["outlets"], "countries": s["countries"], "days": [len(d) for d in reversed(days)],
                                 "headlines": [{"outlet": h["outlet"], "country": h["country"], "title": h["title"], "url": h["url"]} for h in s["headlines"]]})
    ok = [s["last_ok"] for s in state.values() if s["last_ok"]]
    return {"key": key_of(today), "updated": max(ok).isoformat() if ok else None, "headlines": len(now), "outlets": len({h["outlet"] for h in now}), "countries": len({h["country"] for h in now}),
            "groups": [{"id": g, "name": n, "stories": groups[g]} for g, n in conf["groups"].items()], "names": names(heads, today),
            "trends": [{"id": t[0], "name": t[1], "at": state[t[0]]["last_ok"].isoformat() if t[0] in state and state[t[0]]["last_ok"] else None, "items": trends[t[0]]} for t in conf["trends"]],
            "failing": sorted({o[0] for o in conf["outlets"] if state.get(o[3], {}).get("last_error")} | {t[1] for t in conf["trends"] if state.get(t[0], {}).get("last_error")})}


# ---------- the overview in words ----------

def key_of(day):
    return f"topics:{day.isoformat()}"


def document():
    """What the model reads for the overview. The lists of X stay out: the site that publishes them does not want its texts used by models."""
    a = answer()
    out = [f"Headlines of {a['outlets']} outlets from {a['countries']} countries, today and yesterday. The number says how many outlets carry the story."]
    for g in a["groups"]:
        out.append("GROUP: " + g["name"])
        for s in g["stories"]:
            out.append(f"{s['outlets']} outlets, countries {', '.join(s['countries'])}. Outlets per day, last {DAYS} days, oldest first: {', '.join(map(str, s['days']))}.\n" + "\n".join(f"- {h['outlet']}: {h['title']}" for h in s["headlines"][:8]))
    if a["names"]:
        out.append("NAMES in the headlines (outlets): " + ", ".join(f"{n['name']} {n['outlets']}" + (f" ({n['change']} than before)" if n["change"] in ("more", "less") else " (new)" if n["change"] else "") for n in a["names"]))
    for t in a["trends"]:
        if not t["id"].startswith("x-") and t["items"]:
            out.append(f"POPULAR ON {t['name']}:\n" + "\n".join("- " + i["name"] + (f": {i['note']}" if i["note"] else "") for i in t["items"][:12]))
    if not any(g["stories"] for g in a["groups"]):
        raise ValueError("there are no headlines yet")
    return [{"kind": "text", "title": "Headlines and popular topics of " + a["key"][7:], "url": "", "body": "\n\n".join(out), "note": "Only headlines were read, not the articles."}]
