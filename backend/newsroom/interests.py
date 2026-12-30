"""The interests of the reader (R-INT): plain words in the database, and the rules made from them.

@relation(R-INT-1, R-INT-2, R-INT-3, R-INT-4, R-INT-5, R-INT-6, scope=file)
"""
import json
import re

from psycopg.types.json import Jsonb

from . import settings


def pattern(words):
    """agent: also agents. verif*: every word that starts so. A space or hyphen in the word fits both."""
    out = []
    for w in words:
        w = " ".join(w.lower().split())
        if not re.search(r"\w", w):
            continue
        p = "".join(r"\w*" if ch == "*" else r"[\s-]+" if ch in " -" else re.escape(ch) for ch in w)
        out.append(p if w.endswith("*") else p + "(?:s|es)?")
    return r"(?<!\w)(?:" + "|".join(out) + r")(?!\w)" if out else r"(?!)"


def first():
    return json.loads((settings.ROOT / "config" / "interests.json").read_text())


def preference(c):
    """The number of picks, and the words to leave out. The first call takes the words from the file."""
    r = c.execute("select picks, avoid, prepare, prepare_full, prepare_until from preference").fetchone()
    if not r:
        c.execute("insert into preference (avoid) values (%s) on conflict do nothing", [first()["avoid"]])
        r = c.execute("select picks, avoid, prepare, prepare_full, prepare_until from preference").fetchone()
    return r


def seed(c):
    """Once: the first interests, and the sources that belong to them."""
    if c.execute("select 1 from interest limit 1").fetchone():
        return
    d = first()
    for name, words, weight, own in d["interests"]:
        c.execute("insert into interest (name, words, weight, own) values (%s,%s,%s,%s)", [name, words, weight, own])
    for s in d["sources"]:
        c.execute("insert into source (id, name, kind, tier, url, site, config) values (%s,%s,%s,%s,%s,%s,%s) on conflict do nothing", [*s[:6], Jsonb(s[6])])


def rules(c):
    r = settings.rules()
    rows = c.execute("select * from interest where weight > 0 order by id").fetchall()
    r["topics"] = {i["name"]: pattern(i["words"]) for i in rows}
    p = preference(c)
    r["picks"], r["avoid"] = p["picks"], pattern(p["avoid"])
    r["strong"], r["own"] = [i["name"] for i in rows if i["weight"] == 2], [i["name"] for i in rows if i["own"]]
    r["own_words"] = [w.replace("*", "").strip(" -") for i in rows if i["own"] for w in i["words"]]
    return r


def matching(c, words):
    """{key: title} of the items of the last 30 days that have one of these words in the title, newest first."""
    p = re.compile(pattern(words), re.I)
    found = {}
    for r in c.execute("select item_key, title from place join source s on s.id = source_id where s.enabled and published > current_date - 30 order by published desc, item_key"):
        if p.search(r["title"]):
            found.setdefault(r["item_key"], r["title"])
    return found


def matches(c, words):
    """What these words find: the number, and some titles."""
    found = matching(c, words)
    return {"count": len(found), "titles": list(found.values())[:6]}
