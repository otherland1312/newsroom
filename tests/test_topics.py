"""Hot topics (R-TOP)."""
import datetime as dt
import json

import pytest
from newsroom import db, drift, topics, web_get
from test_ask import claude, say  # noqa: F401
from test_background import V

TODAY = dt.date.today()


def rss(*items):
    return ("<rss><channel>" + "".join(f"<item><title>{t}</title><link>{u}</link><pubDate>{(TODAY - dt.timedelta(days=d)).strftime('%a, %d %b %Y')} 10:00:00 GMT</pubDate><description>{b}</description></item>" for t, u, d, b in items) + "</channel></rss>").encode()


BSKY = json.dumps({"trends": [{"displayName": "Volcano <b>x</b>", "description": "People share pictures.", "link": "/profile/a/feed/b", "postCount": 694}]}).encode()
MAST = json.dumps([{"title": "Volcano erupts", "provider_name": "BBC", "url": "https://bbc.com/v", "history": [{"accounts": "127"}]}, {"title": "Bad link", "url": "javascript:alert(1)", "history": []}]).encode()
XPAGE = b'<ol class=trend-card__list><li><span class=trend-name><a href="https://twitter.com/search?q=A" class=trend-link>Volcano &amp; ash</a><span class=tweet-count data-count=22270>22K</span></span></li><li><span class=trend-name><a href="x">Second</a><span class=tweet-count data-count=""></span></span></li></ol><ol class=trend-card__list><li><a>Older hour</a></li></ol>'
GOOG = b'<rss xmlns:ht="https://trends.google.com/trending/rss"><channel><item><title>volcano</title><ht:approx_traffic>2,000+</ht:approx_traffic><ht:news_item><ht:news_item_title>It erupts</ht:news_item_title></ht:news_item></item></channel></rss>'
FRONT = json.dumps({"hits": [{"title": "Low", "objectID": "1", "points": 5}, {"title": "Volcano sim", "objectID": "2", "points": 300}]}).encode()


@pytest.fixture()
def world(client, monkeypatch):
    out = [["BBC", "GB", "world", "f1"], ["Spiegel", "DE", "world", "f2"], ["CBC", "CA", "world", "f3"], ["CNBC", "US", "economy", "f4"], ["BBC", "GB", "economy", "f5"], ["Bloomberg", "US", "economy", "f6"]]
    tr = [["x-us", "X", "x", "t1"], ["bluesky", "Bluesky", "bluesky", "t2"], ["mastodon", "Mastodon", "mastodon", "t3"], ["google-us", "Google", "google", "t4"], ["hn", "Hacker News", "hn", "t5"]]
    monkeypatch.setattr(topics, "config", lambda: {"groups": {"world": "World", "economy": "Economy", "ai": "AI"}, "keep_days": 14, "outlets": out, "trends": tr})
    net = {"f1": rss(("Volcano erupts in Iceland near Grindavik", "https://a/1", 0, ""), ("Volcano in Iceland: Grindavik prepares", "https://a/2", 3, ""), ("Old story", "https://a/3", 40, "")),
           "f2": rss(("Iceland volcano erupts, Grindavik evacuated", "https://b/1", 0, ""), ("Zebra escapes from zoo", "https://b/2", 0, "")),
           "f3": rss(("Grindavik evacuated as Iceland volcano erupts", "https://c/1", 1, "")),
           "f4": rss(("Fed cuts interest rates by quarter point", "https://d/1", 0, ""), ("Best credit cards", "https://d/2", 0, "")),
           "f5": rss(("Federal Reserve: Fed interest rates cut again", "https://a/9", 0, ""), ("Fed interest rates: five charts", "https://a/10", 0, "")),
           "f6": rss(("Traders cheer as Fed lowers interest rates", "https://e/1", 0, "")),
           "t1": XPAGE, "t2": BSKY, "t3": MAST, "t4": GOOG, "t5": FRONT}

    def get(url, **k):
        if isinstance(net[url], Exception):
            raise net[url]
        return net[url]
    monkeypatch.setattr(web_get, "get", get)
    return net


def test_stories_are_counted_by_outlet(client, world):
    """@relation(R-TOP-1, R-TOP-3, scope=function)"""
    assert topics.due() and topics.fetch() and not topics.due()
    a = client.get(V + "/topics").json()
    w, e, _ = a["groups"]
    assert [(s["outlets"], s["countries"]) for s in w["stories"]] == [(3, ["CA", "DE", "GB"])]
    assert w["stories"][0]["days"] == [0, 0, 0, 1, 0, 1, 2]
    assert [s["outlets"] for s in e["stories"]] == [3]                      # BBC has two headlines and counts once
    assert {h["url"] for h in w["stories"][0]["headlines"]} == {"https://a/1", "https://b/1", "https://c/1"}
    with db.pool.connection() as c:
        assert c.execute("select count(*) as n from headline where title in ('Old story', 'Best credit cards')").fetchone()["n"] == 0


def test_social_lists(client, world):
    """@relation(R-TOP-2, scope=function)"""
    topics.fetch()
    t = {x["id"]: x["items"] for x in client.get(V + "/topics").json()["trends"]}
    assert t["x-us"] == [{"name": "Volcano & ash", "note": "", "url": "https://x.com/search?q=Volcano%20%26%20ash", "volume": 22270}, {"name": "Second", "note": "", "url": "https://x.com/search?q=Second", "volume": None}]
    assert t["bluesky"][0]["url"] == "https://bsky.app/profile/a/feed/b" and t["bluesky"][0]["volume"] == 694
    assert t["mastodon"][0]["volume"] == 127 and t["mastodon"][1]["url"] == ""
    assert t["google-us"][0]["note"] == "It erupts" and t["google-us"][0]["volume"] == 2000 and t["hn"][0]["name"] == "Volcano sim"


def test_a_failing_source_keeps_its_list(client, world):
    """@relation(R-TOP-5, scope=function)"""
    topics.fetch()
    world["t1"], world["f3"] = OSError("down"), b"<html>"
    topics.fetch()
    a = client.get(V + "/topics").json()
    assert a["failing"] == ["CBC", "X"] and a["trends"][0]["items"] and a["groups"][0]["stories"][0]["outlets"] == 3
    assert client.get(V + "/newsroom").json()["items"] == []               # headlines do not enter the picks


def test_names_say_more_or_less(client):
    """@relation(R-TOP-3, scope=function)"""
    def head(n, title, day):
        return {"outlet": f"o{n}", "country": "GB", "grp": "world", "title": title, "url": f"{n}{title}{day}", "body": "", "published": TODAY - dt.timedelta(days=day)}
    heads = [head(n, "A long day for Iceland and its people", 0) for n in range(12)] + [head(n, "the talks in Peru go on and on", d) for d in range(2, 6) for n in range(12)] + [head(n, "the talks in Peru go on and on", 0) for n in range(6)]
    assert {n["name"]: n["change"] for n in topics.names(heads, TODAY)} == {"Iceland": "new", "Peru": "less"}


def test_unrelated_headlines_do_not_join():
    """@relation(R-TOP-1, scope=function)"""
    heads = [{"outlet": o, "country": "GB", "grp": "ai", "url": t, "title": t, "body": "", "published": TODAY} for o, t in
             (("a", "The genius of being human"), ("b", "Hacking with almost no human help"), ("c", "Human rights body proposed to China"), ("d", "Trade high"), ("e", "How to trade it"), ("f", "Trade remains light"))]
    assert drift.stories(heads) == [] and drift.stories([]) == []


def test_overview_in_words(client, claude, world, monkeypatch):   # noqa: F811
    """@relation(R-TOP-4, scope=function)"""
    from fake_claude import seen
    key = topics.key_of(TODAY)
    assert "no headlines yet" in say(client, key)[1][-1]["text"]
    topics.fetch()
    code, ev = say(client, key)
    assert code == 200 and ev[-1]["event"] == "done"
    text = seen[0]["messages"][0]["content"][0]["source"]["data"]
    assert "3 outlets, countries CA, DE, GB" in text and "POPULAR ON Bluesky" in text and "ash" not in text        # nothing from X
    assert "general drift" in seen[0]["messages"][0]["content"][1]["text"]
    say(client, key, "And then?")
    assert seen[1]["messages"][0] == seen[0]["messages"][0]
    assert client.get(V + "/ask", params={"key": key}).json()["messages"][0]["parts"][0]["text"] == "What is the general drift today?"
    assert say(client, "topics:2020-01-01")[0] == 404
    assert client.get(V + "/newsroom").status_code == 200
