"""Posters that are made before the reader opens the item (R-POST-9), and what the page Posters shows about them (R-POST-10).

@relation(R-POST-9, R-POST-10, scope=file)
"""
import datetime as dt
import logging
import threading

from . import ask, db, effort, interests, items, llm, poster, settings
from .poster import waits
from .today import edition

log = logging.getLogger("newsroom")
_failed = {}                    # how often preparing an item did not work
_lock = threading.Lock()        # for waits and _now
_now = {"going": False, "stopped": None}      # stopped: the day on which the reader pressed Stop


def setting():
    with db.pool.connection() as c:
        return interests.preference(c)


def stories():
    """Keys of the list of the day, and of the other new items of today, the best first. Only kinds that can have a poster."""
    day, today, built, _, state, _ = edition()
    by = {i["key"]: i for i in built}

    def fits(k):
        return k in by and items.kind(by[k]["kind"])["poster"] and not state.get(k, {}).get("hidden")
    new = [i["key"] for i in built if i["first_seen"][:10] == day.isoformat() and i["key"] not in today]
    return [k for k in today if fits(k)], [k for k in new if fits(k)], by


def jobs(keys, whole, asked=False):
    """What is missing, the quick ones first. A poster that the reader deleted stays away."""
    with db.pool.connection() as c:
        have = {r["item_key"]: r for r in c.execute("select item_key, state, html <> '' as made, quick, unwanted, error from poster where item_key = any(%s)", [keys])}
    quick, full = [], []
    for k in dict.fromkeys(keys):
        p = have.get(k)
        if p and (p["unwanted"] or p["state"] == "working") or not asked and _failed.get(k, 0) > 1:
            continue
        missing = not p or not p["made"] and (asked or p["error"].startswith("The server was restarted"))
        if missing:
            quick.append((k, "quick", asked))
        if whole and (missing or p["made"] and p["quick"]):
            full.append((k, "full", asked))
    return quick + full


def held(asked=False, s=None):
    """Why nothing is made now, or an empty text. asked: the reader pressed the button for it."""
    a, until = ask.status(), (s or setting())["prepare_until"]
    if not a["connected"]:
        return "No model is connected yet."
    if a["paid"] and a["spent"] >= a["limit"]:
        return f"The limit of ${a['limit']:.0f} for this month is reached."
    if not asked:
        if not settings.AI_PREPARE:
            return "Preparing is switched off on the server."
        if a["paid"]:
            return "Your model costs money for each poster, so none is made without a click."
        if _now["stopped"] == dt.date.today():
            return "You stopped it for today."
    used, most = (llm.about()["used"] or {}).get("percent", 0), max(until, poster.MOST_USED) if asked else until
    return f"{used}% of your Claude plan is used. Posters stop at {most}%." if used >= most else ""


def _tell(keys):
    with db.pool.connection() as c:
        for k in keys:
            poster.tell(c, k)


def run(keys=None, whole=False):
    """keys: these, because the reader asked for them. Otherwise what the setting says. One after the other."""
    asked, s = keys is not None, setting()
    if not asked:
        if s["prepare"] == "none" or _now["going"] or held(s=s):
            return
        today, new, _ = stories()
        keys, whole = today + (new if s["prepare"] == "new" else []), s["prepare_full"]
    todo = jobs(keys, whole, asked)
    with _lock:
        there = {w[:2] for w in waits}
        waits[:] = sorted([*waits, *[j for j in todo if j[:2] not in there]], key=lambda j: (not j[2], j[1] == "full"))
        first, _now["going"] = not _now["going"], True
    _tell({j[0] for j in todo})
    if first:
        work()


def work():
    bad = 0
    try:
        while True:
            with _lock:
                if not waits or bad > 1:
                    _now["going"] = False
                    break
                key, what, asked = waits.pop(0)
            if held(asked):
                _tell([key])
            else:
                bad = 0 if make(key, what) else bad + 1
    finally:
        clear()
        _now["going"] = False


def clear():
    with _lock:
        rest = {w[0] for w in waits}
        waits.clear()
    _tell(rest)


def make(key, what):
    """False: it did not work. The reader sees nothing of it, and opening the item tries again."""
    with db.pool.connection() as c:
        if what == "quick":
            c.execute("delete from poster where item_key = %s and state = 'failed' and html = '' and not unwanted", [key])
            new = c.execute("insert into poster (item_key, step) select key, 'Reading the source' from item where key = %s on conflict do nothing returning 1", [key]).fetchone()
        else:
            new = c.execute("update poster set state = 'working', step = 'Reading the source', error = '', asked_at = now() where item_key = %s and state = 'ready' and quick returning 1", [key]).fetchone()
        poster.tell(c, key)
        if not new:
            return True      # the reader was faster
    try:
        poster.quick(key) if what == "quick" else poster.full(key, poster.get(key))
        return True
    except Exception as ex:
        log.warning("prepare %s: %s", key, ex)
        _failed[key] = _failed.get(key, 0) + 1
        with db.pool.connection() as c:
            c.execute("delete from poster where item_key = %s and html = ''", [key])
            c.execute("update poster set state = 'ready', step = '' where item_key = %s", [key])
            poster.tell(c, key)
        return False


def start(keys=None, whole=False):
    threading.Thread(target=run, args=(keys, whole), daemon=True, name="prepare").start()


def stop():
    """The one that is being made is finished."""
    _now["stopped"] = dt.date.today()
    clear()


def changed():
    """The reader chose something else: it counts at once."""
    _now["stopped"] = None
    clear()
    if not settings.OFFLINE:
        start()


def answer():
    """For the page Posters."""
    s = setting()
    today, new, by = stories()
    used = effort.of_items(today + new)

    def rows(keys):
        return [{"key": k, "title": by[k]["title"], "kind": by[k]["kind"], "tokens": used.get(k, 0)} for k in keys]

    def missing(keys):
        j = [w for _, w, _ in jobs(keys, True, True)]
        return {"quick": j.count("quick"), "full": j.count("full")}
    with db.pool.connection() as c:
        signs = poster.signs(c, today + new)
    return {**{k: s[k] for k in ("prepare", "prepare_full", "prepare_until")}, "held": held(s=s), "held_asked": held(True, s), "used": llm.about()["used"], "running": _now["going"], "typical": effort.typical(),
            "today": rows(today), "new": rows(new), "signs": signs, "missing": {"today": missing(today), "new": missing(new)}}
