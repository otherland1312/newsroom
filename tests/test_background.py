import datetime as dt
import json
import re
import threading

import psycopg
import pytest
from newsroom import choose, db, fetch, interests, pictures, settings, web_get
from newsroom.sources import feed
from newsroom.text import item_key, plain

T = dt.date.today()
RULES = settings.rules() | {"topics": {n: interests.pattern(w) for n, w, *_ in json.loads((settings.ROOT / "config" / "interests.json").read_text())["interests"]}}
V = "/api/v1"


def P(title, url, days=1, **k):
    return {"title": title, "url": url, "published": (T - dt.timedelta(days=days)).isoformat(), **k}


def hn(title, url, votes=500, comments=3, **k):
    return P(title, url, data={"votes": votes, "comments": comments, "discussion": "https://news.ycombinator.com/item?id=1"}, **k)


def by_key(client):
    return {i["key"]: i for i in client.get(V + "/newsroom").json()["items"]}


# ---------- keys and feeds ----------

def test_same_item_same_key():
    assert {item_key(u) for u in ("https://arxiv.org/abs/2612.01234v2", "http://arxiv.org/pdf/2612.01234", "https://huggingface.co/papers/2612.01234")} == {"arxiv:2612.01234"}
    assert item_key("https://youtu.be/kCc8FmEb1nY") == item_key("https://www.youtube.com/watch?v=kCc8FmEb1nY&t=3")
    assert item_key("https://www.x.org/p/?utm_source=q") == item_key("https://x.org/p")
    assert item_key("https://x.org/p?id=1") != item_key("https://x.org/p?id=2")
    assert len(item_key("https://x.org/?a=" + "b" * 3000)) < 100


def test_hostile_feed():
    """@relation(R-QUA-3, scope=function)"""
    rss = b'''<rss><channel><item><title>A &amp;amp; B</title><link>https://x.org/p/1</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate>
      <description>&lt;script&gt;bad()&lt;/script&gt;&lt;p onclick="x"&gt;Hi&lt;/p&gt;&lt;img alt="" src="/a.png"&gt;</description></item>
      <item><title>J</title><link>javascript:alert(1)</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>'''
    a = feed.parse(rss)
    assert [(x["title"], x["published"], x["body"], x["image_url"]) for x in a] == [("A & B", "2026-12-22", "Hi", "https://x.org/a.png")]
    with pytest.raises(ValueError):
        feed.parse(b'<!DOCTYPE a [<!ENTITY x "y">]><rss/>')
    assert "\x00" not in plain("a\x00b")


@pytest.mark.parametrize("url", ["http://127.0.0.1/x", "http://192.168.0.1/x.png", "http://[::1]/", "file:///etc/passwd", "http://100.64.0.1/x"])
def test_home_network_is_out_of_reach(url):
    """@relation(R-QUA-3, scope=function)"""
    with pytest.raises(ValueError):
        web_get.check_public(url)


def test_text_is_clean():
    assert plain('<p><a href="x">Download PDF</a></p><p>Access (<a href="y">details</a>); <b>n</b>ew</p><p>Next</p>') == "Access (details); new Next"
    assert plain("a < b and <br>c") == "a < b and c"


# ---------- choosing ----------

def test_merge_points_and_discussion(client, net):
    """@relation(R-CORE-3, R-CORE-8, R-ARC-2, scope=function)"""
    net["hamel"] = [P("Evaluating agents", "https://hamel.dev/1")]
    net["hn"] = [hn("Evaluating agents", "https://hamel.dev/1/")]
    fetch.fetch_all()
    i, = by_key(client).values()
    assert (i["kind"], i["sources"], i["score"]) == ("article", ["Hamel Husain", "Hacker News"], 10)
    assert i["score"] == sum(r["points"] for r in i["reasons"])
    assert i["discussion"] == {"url": "https://news.ycombinator.com/item?id=1", "comments": 3}
    assert all(set(r) >= {"code", "points"} for r in i["reasons"]) and "<" not in json.dumps(i)


def test_weak_story_only_joins(client, net):
    net["hamel"] = [P("Post", "https://hamel.dev/1")]
    net["hn"] = [hn("Post", "https://hamel.dev/1", weak=True), hn("Cats", "https://cats.org/", weak=True)]
    fetch.fetch_all()
    items = by_key(client)
    assert list(items) == ["url:hamel.dev/1"] and items["url:hamel.dev/1"]["discussion"]


def test_blocked_never_in_today(client, net):
    """@relation(R-CORE-4, scope=function)"""
    net["hf"] = [P("Benchmark of clinical agents", "https://huggingface.co/papers/2612.00001", body="agent agent", data={"votes": 90, "trending": True})]
    net["hamel"] = [P("Agents changes everything!!", "https://hamel.dev/2")]
    fetch.fetch_all()
    d = client.get(V + "/newsroom").json()
    assert len(d["items"]) == 2 and d["today"] == []


def test_slots(client, net):
    """@relation(R-CORE-2, scope=function)"""
    net["hamel"] = [P(f"Agent post {n}", f"https://hamel.dev/{n}") for n in range(5)]
    net["metr"] = [P("Other post", "https://metr.org/1")]
    net["hf"] = [P(f"Agent paper {n}", f"https://huggingface.co/papers/2612.0000{n}", body="", data={"votes": n, "trending": False}) for n in range(6)]
    fetch.fetch_all()
    d = client.get(V + "/newsroom").json()
    kinds = [next(i for i in d["items"] if i["key"] == k)["kind"] for k in d["today"]]
    assert kinds.count("article") == 2 and kinds.count("hf") == 3 and "url:metr.org/1" in d["today"]
    net["interconnects"] = [P("Agent evals in the loop", "https://www.interconnects.ai/p/1")]
    fetch.fetch_all()
    assert client.get(V + "/newsroom").json()["today"] == d["today"]   # fixed for the day


def test_only_teaching_changes_the_taste(client, net):
    """@relation(R-INT-7, R-CORE-6, scope=function)"""
    net["hamel"] = [P(f"Post {n}", f"https://hamel.dev/{n}") for n in range(4)]
    fetch.fetch_all()
    before = by_key(client)["url:hamel.dev/3"]["score"]
    def say(n, **f):
        client.patch(V + "/state", json={"changes": {f"url:hamel.dev/{n}": f}})
        return by_key(client)["url:hamel.dev/3"]["score"] - before
    assert by_key(client)["url:hamel.dev/0"]["like"][0] == "Hamel Husain"      # the page can say what it learns
    assert [say(n, star=True) for n in range(3)] == [0, 0, 0]                   # saved: for later, nothing else
    assert [say(n, more=True) for n in range(3)] == [1, 1, 2]                   # one answer counts, three count double
    assert [say(n, more=False) for n in range(3)] == [1, 1, 0]                  # taken back
    assert say(0, hidden=True) == -1


# ---------- failure, storage, devices ----------

def test_failed_source_keeps_items(client, net):
    """@relation(R-CORE-5, scope=function)"""
    net["hamel"] = [P("Post", "https://hamel.dev/1")]
    fetch.fetch_all()
    net["hamel"] = OSError("down")
    fetch.fetch_all()
    s = next(s for s in client.get(V + "/sources").json()["sources"] if s["id"] == "hamel")
    assert len(by_key(client)) == 1 and "down" in s["last_error"] and s["last_ok"]
    net["metr"] = [P("Bad date", "https://metr.org/1") | {"published": "2026-99-99"}, ]
    fetch.fetch_all()   # one broken source must not stop the others
    assert client.get("/health").json()["failing_sources"] == 2


def test_two_devices(client, net):
    """@relation(R-HOST-10, R-QUA-2, scope=function)"""
    net["hamel"] = [P(f"Post {n}", f"https://hamel.dev/{n}") for n in range(20)]
    fetch.fetch_all()
    ks = [f"url:hamel.dev/{n}" for n in range(20)]
    ts = [threading.Thread(target=lambda f=f, k=k: client.patch(V + "/state", json={"changes": {k: {f: True}}})) for k in ks for f in ("star", "done", "queued")]
    [t.start() for t in ts], [t.join() for t in ts]
    st = client.get(V + "/newsroom").json()["state"]
    assert all(st[k]["star"] and st[k]["done"] and st[k]["queued"] and not st[k]["hidden"] for k in ks)
    client.patch(V + "/state", json={"changes": {ks[0]: {"star": False}}})
    s = client.get(V + "/newsroom").json()["state"][ks[0]]
    assert not s["star"] and s["done"]


def test_change_is_announced(client, net):
    """@relation(R-HOST-10, scope=function)"""
    net["hamel"] = [P("Post", "https://hamel.dev/1")]
    fetch.fetch_all()
    with psycopg.connect(settings.DATABASE, autocommit=True) as c:
        c.execute("listen newsroom")
        client.patch(V + "/state", json={"client": "tab1", "changes": {"url:hamel.dev/1": {"star": True}}})
        n = json.loads(next(c.notifies(timeout=5)).payload)
    assert (n["table"], n["client"], n["key"], n["state"]["star"]) == ("item_state", "tab1", "url:hamel.dev/1", True)


def test_old_items_go_starred_stay(client, net):
    net["hamel"] = [P("Old", "https://hamel.dev/1"), P("Kept", "https://hamel.dev/2")]
    fetch.fetch_all()
    client.patch(V + "/state", json={"changes": {"url:hamel.dev/2": {"star": True}}})
    with db.pool.connection() as c:
        c.execute("update item set first_seen = current_date - 90")
    net["hamel"] = []
    fetch.fetch_all()
    with db.pool.connection() as c:
        assert [r["key"] for r in c.execute("select key from item")] == ["url:hamel.dev/2"]


def test_away(client, net):
    net["hamel"] = [P("Agent evals", "https://hamel.dev/1")]
    fetch.fetch_all()
    client.get(V + "/newsroom")
    with db.pool.connection() as c:
        c.execute("update visit set day = current_date - 8")
    d = client.get(V + "/newsroom").json()
    assert d["away_days"] == 8 and d["catch_up"] == ["url:hamel.dev/1"]
    client.post(V + "/visit", json={})
    assert client.get(V + "/newsroom").json()["away_days"] == 0


def test_search_finds_word_forms_in_full_text(client, net):
    net["hamel"] = [P("Title", "https://hamel.dev/1", body="x " * 3000 + "We were evaluating judges"), P("Other", "https://hamel.dev/2")]
    fetch.fetch_all()
    assert client.get(V + "/search", params={"q": "judge evaluation"}).json()["keys"] == ["url:hamel.dev/1"]
    assert client.get(V + "/search", params={"q": "'; drop table item; --"}).status_code == 200
    assert "judges" in client.get(V + "/items/text", params={"key": "url:hamel.dev/1"}).json()["body"]


def test_migration_down_and_up(client):
    """@relation(R-HOST-8, scope=function)"""
    assert db.migrate(0) == 0
    with psycopg.connect(settings.DATABASE) as c:
        assert [r[0] for r in c.execute("select tablename from pg_tables where schemaname = 'public'")] == ["migration"]
    db.migrate()


def test_move_from_first_version(client, tmp_path):
    """@relation(R-HOST-5, scope=function)"""
    from newsroom import move
    move.pool = db.pool
    place = {"title": "A", "url": "https://hamel.dev/1", "date": T.isoformat(), "text": "t", "by": "", "words": 900, "img": None}
    (tmp_path / "items.json").write_text(json.dumps({"url:hamel.dev/1": {"first": T.isoformat(), "places": {"hamel": place}}}))
    (tmp_path / "state.json").write_text(json.dumps({"url:hamel.dev/1": {"star": True, "seen": True, "nb": True, "t": "x"}}))
    (tmp_path / "meta.json").write_text(json.dumps({"editions": {T.isoformat(): ["url:hamel.dev/1"]}, "visit": None}))
    for _ in range(2):   # twice does no harm
        assert move.move(tmp_path)["state"] == 1
    d = client.get(V + "/newsroom").json()
    assert d["today"] == ["url:hamel.dev/1"] and d["state"]["url:hamel.dev/1"] == {"star": True, "done": True, "hidden": False, "queued": True, "sent": False, "more": False}


# ---------- access ----------

@pytest.mark.parametrize("headers", [{"tailscale-user-login": ""}, {"tailscale-user-login": "other@example.org"}, {"host": "evil.example"}, {"origin": "https://evil.example"}])
def test_only_the_reader(client, headers):
    """@relation(R-HOST-4, scope=function)"""
    for path in ("/", V + "/newsroom", V + "/remarks", V + "/docs.json"):
        assert client.get(path, headers=headers).status_code == 403
    assert client.patch(V + "/state", json={"changes": {}}, headers=headers).status_code == 403


def test_form_post_from_elsewhere_is_refused(client):
    assert client.post(V + "/visit", content="{}", headers={"content-type": "text/plain"}).status_code == 403


def test_no_files_outside_web(client):
    for p in ("/../backend/config/rules.json", "/%2e%2e/backend/pyproject.toml", "/..%2f..%2fetc/passwd"):
        assert client.get(p).status_code == 404


# ---------- remarks ----------

def test_remarks(client):
    """@relation(R-REM-2, R-REM-4, R-REM-5, R-REM-7, R-REM-8, scope=function)"""
    place = {"page": "today", "view": "newspaper", "view_version": "1", "element": ".t", "text": "Title", "x": 10, "y": 20, "width": 1440, "height": 900, "mode": "dark", "zoom": 1}
    r = client.post(V + "/remarks", json={"text": "too big\n# fake heading", "place": place, "item_key": "k", "item_title": "Post"}).json()
    assert r["place"] == place and r["app_version"] and r["state"] == "open"
    md = client.get(V + "/remarks/open.md").text
    assert all(x in md for x in ("> too big", "> # fake heading", "newspaper", "1440 x 900", "Post"))
    done = client.patch(f"{V}/remarks/{r['id']}", json={"state": "done", "requirement": "R-ARC-3"}).json()
    assert done["done_version"] and done["requirement"] == "R-ARC-3"
    assert "too big" not in client.get(V + "/remarks/open.md").text
    assert client.post(V + "/remarks", json={"text": "", "place": {}}).status_code == 422
    assert client.delete(f"{V}/remarks/{r['id']}").status_code == 204 and client.get(V + "/remarks").json() == []


# ---------- sources ----------

def test_add_and_remove_source(client, net, monkeypatch):
    """@relation(R-QUA-8, scope=function)"""
    f = f'<rss><channel><title>My Blog</title><item><title>A</title><link>https://b.org/1</link><pubDate>{T.isoformat()}</pubDate></item></channel></rss>'.encode()
    pages = {"https://b.org": b'<html><link rel="alternate" type="application/rss+xml" href="/x.xml"></html>', "https://b.org/x.xml": f,
             "https://www.youtube.com/@c": b'"channelId":"UC0000000000000000000000","externalId":"UC1111111111111111111111"'}

    def get(url, **k):
        if url not in pages:
            raise OSError("404")
        return pages[url]
    monkeypatch.setattr(web_get, "get", get)
    r = client.post(V + "/sources", json={"url": "b.org"})
    assert r.status_code == 201 and r.json()["name"] == "My Blog"
    assert client.post(V + "/sources", json={"url": "b.org"}).status_code == 409
    assert client.post(V + "/sources", json={"url": "nothing.org"}).status_code == 422
    from newsroom.api import find_feed
    assert find_feed("https://www.youtube.com/@c")[0].endswith("UULF1111111111111111111111")
    sid = r.json()["id"]
    assert client.patch(f"{V}/sources/{sid}", json={"enabled": False}).json()["ok"]
    assert not next(s for s in client.get(V + "/sources").json()["sources"] if s["id"] == sid)["enabled"]


def image(w=800, h=500, color="red", fmt="PNG", mode="RGB"):
    import io
    from PIL import Image
    b = io.BytesIO()
    Image.new(mode, (w, h), color).save(b, fmt)
    return b.getvalue()


def test_picture_limit(monkeypatch, tmp_path):
    """@relation(R-HOST-7, scope=function)"""
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    monkeypatch.setattr(web_get, "get", lambda url, **k: image())
    size = len(pictures.picture("https://x.org/a")[0])
    monkeypatch.setattr(settings, "PICTURE_BYTES", 3 * size)
    for n in range(8):
        assert pictures.picture(f"https://x.org/{n}")[1:] == (800, 500)
    assert sum(f.stat().st_size for f in tmp_path.iterdir()) <= 3 * size
    for bad in (b"<svg onload=alert(1)>", b"\x89PNG broken", b""):
        monkeypatch.setattr(web_get, "get", lambda url, **k: bad)
        assert pictures.picture("https://x.org/" + str(bad)) is None


def test_big_and_clear_pictures(monkeypatch, tmp_path):
    import io
    from PIL import Image
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    monkeypatch.setattr(web_get, "get", lambda url, **k: image(4000, 1000, (0, 0, 0, 0), mode="RGBA"))
    b, w, h = pictures.picture("https://x.org/clear.png")
    assert (w, h) == (1500, 375) and Image.open(io.BytesIO(b)).getpixel((5, 5)) == (255, 255, 255)


def test_many_pictures_at_once(monkeypatch, tmp_path):
    """Requests must not trip over the files of each other. Failed once in the browser test."""
    from concurrent.futures import ThreadPoolExecutor
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    b = image(40, 30)
    monkeypatch.setattr(web_get, "get", lambda url, **k: b)
    monkeypatch.setattr(settings, "PICTURE_BYTES", 5 * len(pictures.picture("https://x.org/a")[0]))
    with ThreadPoolExecutor(16) as ex:
        assert all(ex.map(pictures.picture, [f"https://x.org/{n % 40}" for n in range(3000)]))


def test_new_kind_of_source_is_one_file(client, monkeypatch):
    """The example in the guide works as it stands there: fetched, joined, with points, in the list, and picked.

    @relation(R-ARC-6, scope=function)
    """
    import sys
    from pathlib import Path

    import newsroom.sources as s
    folder = Path(s.__path__[0])
    code = re.search(r"```python\n(.*?)```", (folder / "README.md").read_text(), re.S)[1]
    story = {"title": "An agent benchmark for coding agents", "url": "https://x.org/a", "short_id_url": "https://lobste.rs/s/1", "created_at": dt.date.today().isoformat() + "T08:00:00-06:00",
             "submitter_user": "ann", "description_plain": "", "score": 40, "comment_count": 7}
    monkeypatch.setattr(web_get, "get", lambda url, **k: json.dumps([story, {**story, "title": "An evaluation of agents", "url": "", "short_id_url": "https://lobste.rs/s/2"}]).encode())
    f = folder / "zz_lobsters.py"
    f.write_text(code)
    try:
        fetch.seed()
        client.patch(V + "/sources/lobsters", json={"tier": 1})
        fetch.seed()      # the next start: the choice of the reader stays
        assert fetch.fetch_all(only="lobsters")
        assert [(x["tier"], x["last_error"], x["last_count"]) for x in client.get(V + "/sources").json()["sources"] if x["id"] == "lobsters"] == [(1, None, 2)]
        d = client.get(V + "/newsroom").json()
        a, b = [next(i for i in d["items"] if i["url"] == u) for u in ("https://x.org/a", "https://lobste.rs/s/2")]
        assert a["kind"] == b["kind"] == "lobsters" and a["discussion"] == {"url": "https://lobste.rs/s/1", "comments": 7} and a["score"] >= 6
        with db.pool.connection() as c:
            rules = interests.rules(c)
        assert choose.pick([{**a, "age": 0}], rules["slots"], set(), rules["max_age"], rules["min_score"]) == [a["key"]]      # a free place, without a word in rules.json
        assert choose.catch_up([{**a, "age": 0}], a["first_seen"], 5, set(), rules) == [a["key"]]
    finally:
        f.unlink()
        sys.modules.pop("newsroom.sources.zz_lobsters", None)
