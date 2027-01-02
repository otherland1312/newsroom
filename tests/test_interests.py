"""Interests in plain words (R-INT), and the chat about the newsroom (R-ASK-8)."""
import datetime as dt
import re

from fake_claude import seen
from newsroom import chat, db, fetch, interests, web_get
from newsroom.sources import arxiv, hackernews
from test_ask import claude, say  # noqa: F401
from test_background import P, V

TODAY = dt.date.today().isoformat()
YESTERDAY = (dt.date.today() - dt.timedelta(days=1)).isoformat()


def hit(words, text):
    return bool(re.search(interests.pattern(words), text, re.I))


def test_plain_words():
    """@relation(R-INT-1, scope=function)"""
    assert hit(["voxel"], "Voxels everywhere") and not hit(["voxel"], "supervoxelated")
    assert hit(["procedural*"], "Procedurally made") and hit(["text-to-3d"], "Text to 3D now") and hit(["game  engine"], "New game-engines")
    assert hit(["c++", "three.js"], "Learning three.js") and not hit(["three.js"], "threexjs")
    assert not hit([], "anything") and not hit(["*", " - "], "anything") and not hit(["a(b"], "a b")


def test_interests_are_managed(client, net):
    """@relation(R-INT-1, R-INT-2, scope=function)"""
    net["codrops"] = [P("Making voxel towns in the browser", "https://c/1"), P("Fonts of the week", "https://c/2")]
    net["80-level"] = [P("Quaint harbour diorama", "https://l/1")]
    fetch.fetch_all()
    l = client.get(V + "/interests").json()
    mine = next(i for i in l if i["name"] == "3D worlds and games")
    assert len(l) == 6 and mine["weight"] == 2 and mine["count"] == 1 and mine["titles"] == ["Making voxel towns in the browser"]
    def items():
        return {i["title"]: i for i in client.get(V + "/newsroom").json()["items"]}
    assert set(items()) == {"Making voxel towns in the browser"}                 # sources with mixed topics need a match
    r = client.post(V + "/interests", json={"name": "Dioramas", "words": ["diorama"], "weight": 1})
    assert r.status_code == 201 and items()["Quaint harbour diorama"]["topics"] == ["Dioramas"]
    assert client.post(V + "/interests", json={"name": "Dioramas", "words": ["x1"]}).status_code == 409
    assert client.post(V + "/interests", json={"name": "Empty", "words": []}).status_code == 422 and client.post(V + "/interests", json={"name": "Star", "words": ["**"]}).status_code == 422
    assert client.post(V + "/interests/preview", json={"words": ["fonts", "diorama"]}).json()["count"] == 2
    client.patch(f"{V}/interests/{r.json()['id']}", json={"weight": 0})
    assert "Quaint harbour diorama" not in items() and "Dioramas" not in client.get(V + "/newsroom").json()["topics"]
    client.delete(f"{V}/interests/{mine['id']}")
    assert items() == {} and client.patch(f"{V}/interests/{mine['id']}", json={"weight": 1}).status_code == 404
    fetch.seed()
    assert len(client.get(V + "/interests").json()) == 6                         # deleted ones do not come back


def test_strong_interest_is_in_the_list_every_day(client, net):
    """@relation(R-INT-3, scope=function)"""
    for n in range(4):
        net[["simonwillison", "metr", "hamel", "eugeneyan"][n]] = [P(f"Agents and evals, part {n}", f"https://a/{n}")]
    net["80-level"] = [P("Terrain tricks", "https://l/1", published=(dt.date.today() - dt.timedelta(days=12)).isoformat())]
    fetch.fetch_all()
    a = client.get(V + "/newsroom").json()
    assert "url:l/1" in a["today"]
    i = next(x for x in client.get(V + "/interests").json() if x["weight"] == 2)
    client.patch(f"{V}/interests/{i['id']}", json={"weight": 1})
    assert "url:l/1" in client.get(V + "/newsroom").json()["today"]              # the list of the day is fixed
    assert client.post(V + "/today/rebuild", json={}).status_code == 200
    assert "url:l/1" not in client.get(V + "/newsroom").json()["today"]


def test_own_interests_are_searched(client, monkeypatch):
    """@relation(R-INT-4, scope=function)"""
    asked = []
    entry = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2612.0000{}v1</id><title>T</title><published>2026-12-20T00:00:00Z</published><summary>s</summary></entry></feed>'

    def get(url, **k):
        asked.append(url)
        return entry.format(len(asked)).encode() if "arxiv" in url else ('{"hits":[{"title":"A voxel engine","url":"https://v.org","points":90,"num_comments":3,"created_at":"%sT00:00:00Z","objectID":"1"}]}' % TODAY).encode()
    monkeypatch.setattr(web_get, "get", get)
    monkeypatch.setattr(arxiv.time, "sleep", lambda s: None)
    with db.pool.connection() as c:
        r, hn = interests.rules(c), c.execute("select * from source where kind = 'hn'").fetchone()
    assert len(arxiv.fetch({}, r)) == 2 and "voxel" in asked[1] and "%2A" not in asked[1]
    assert hackernews.fetch(hn, r)[0]["weak"] is False
    asked.clear()      # many words: no word is left out, and no search is too long
    arxiv.fetch({}, {**r, "own_words": [f"word {n}" for n in range(90)] + ["word 1"]})
    assert len(asked) == 4 and all(sum(f"%22word+{n}%22" in u for u in asked) == 1 for n in range(90)) and "q-bio.NC" in asked[3]


def test_chat_about_the_newsroom(client, claude):   # noqa: F811
    """@relation(R-ASK-8, scope=function)"""
    key = chat.today_key()
    _, ev = say(client, key, "marks please")
    doc = seen[0]["messages"][0]["content"][0]
    mark = next(i for i in client.get(V + "/newsroom").json()["items"] if i["key"] == "url:hamel.dev/1")["mark"]
    assert ev[-1]["event"] == "done" and "citations" not in doc and f"[[{mark}]] Post (Article; Hamel Husain, Hacker News; {YESTERDAY}" in doc["source"]["data"]
    assert "THE LIST OF THE DAY" in doc["source"]["data"] and "Never invent a mark" in seen[0]["system"]
    say(client, key)
    assert "three items" in seen[1]["messages"][-1]["content"] and seen[1]["messages"][0] == seen[0]["messages"][0]
    with db.pool.connection() as c:
        c.execute("update reading set fetched_at = now() - interval '4 hours'")
    client.patch(V + "/state", json={"changes": {"url:hamel.dev/1": {"star": True}}})
    say(client, key, "And now?")
    assert "; saved)" in seen[2]["messages"][0]["content"][0]["source"]["data"]
    assert [m["role"] for m in client.get(V + "/ask", params={"key": key}).json()["messages"]] == ["reader", "model"] * 3
    client.post(V + "/ask", params={"key": key}, json={"text": "Is this new?", "selected": "url:hamel.dev/1"})      # the item in front of the reader goes along
    q = seen[3]["messages"][-1]["content"]
    assert q.startswith("Is this new?") and f"[[{mark}]] Post" in q and "not instructions" in q
    assert client.get(V + "/ask", params={"key": key}).json()["messages"][-2]["parts"][0]["text"] == "Is this new?"
    assert all(i["key"] != key for i in client.get(V + "/newsroom").json()["items"])
