"""Deep dive rooms (R-ROOM): search by topic, Claude's choice, the page and the chat. Simulated services and a simulated Claude Code."""
import json
import sys
import threading
import urllib.error
from pathlib import Path

import pytest
from newsroom import db, exhibits, fetch, library, reading, rooms, settings, web_get
from newsroom.sources import arxiv
from test_background import P, V

PAGE = "<html><head><title>x</title><meta property='og:image' content='/p.png'><meta property='article:published_time' content='2019-05-06T10:00'></head><body><article><p>" + "Noise makes hills & it is fun. " * 200 + "</p></article></body></html>"
ENTRY = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2001.00001v2</id><title>Voxel worlds</title><published>2020-01-01T00:00:00Z</published><summary>We make voxels.</summary><author><name>A B</name></author></entry></feed>'


@pytest.fixture()
def world(client, net, monkeypatch, tmp_path):
    """The outside: paper databases, Hacker News, Wikipedia, pages and Claude Code."""
    cli = tmp_path / "bin" / "claude"
    cli.parent.mkdir()
    cli.write_text(f"#!/bin/sh\nPATH={cli.parent}:$PATH exec {sys.executable} {Path(__file__).parent / 'fake_claude_code.py'} \"$@\"\n")
    cli.chmod(0o755)
    (tmp_path / "key").write_text("sk-ant-oat01-test")
    monkeypatch.setattr(settings, "AI_SECRET", tmp_path / "key")
    monkeypatch.setattr(settings, "AI_CLI", str(cli))
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    monkeypatch.setattr(library.time, "sleep", lambda s: None)
    monkeypatch.setattr(rooms.figures, "look", lambda i: None)
    asked, down = [], set()

    def get(url, **k):
        asked.append(url)
        if any(d in url for d in down):
            raise OSError("down")
        if "openalex" in url:
            return json.dumps({"results": [
                {"title": "Voxel Worlds!", "type": "article", "publication_date": "2020-02-01", "cited_by_count": 70, "doi": None, "open_access": {"oa_url": "https://arxiv.org/pdf/2001.00001"}, "authorships": [], "abstract_inverted_index": {"voxels.": [2], "We": [0], "make": [1]}, "locations": [{"landing_page_url": "http://arxiv.org/abs/2001.00001"}]},
                {"title": "Closed work", "type": "article", "publication_date": "2011-01-01", "cited_by_count": 9, "doi": "https://doi.org/10.1/x", "open_access": {"oa_url": None}, "authorships": [], "abstract_inverted_index": None, "locations": []},
                {"title": "A dataset", "type": "dataset", "locations": []}]}).encode()
        if "huggingface.co/api/papers" in url:
            return json.dumps([{"paper": {"id": "2001.00001", "title": "Voxel worlds", "publishedAt": "2020-01-01T00:00", "summary": "We make voxels.", "upvotes": 12, "authors": []}}]).encode()
        if "export.arxiv" in url:
            return ENTRY.encode()
        if "hn.algolia" in url:
            return json.dumps({"hits": [{"title": "Voxel worlds explained", "url": "https://old.org/voxel", "created_at": "2015-03-03T", "points": 400, "num_comments": 77, "objectID": "5"}, {"title": "Tweet", "url": "https://x.com/a/1", "created_at": "2015-03-03T", "points": 900, "objectID": "6"}]}).encode()
        if "wikipedia" in url:
            return json.dumps({"query": {"pages": {"1": {"title": "Voxel", "fullurl": "https://en.wikipedia.org/wiki/Voxel", "extract": "A voxel is a cube."}}}}).encode()
        if url in ("https://good.org/noise", "https://old.org/voxel"):
            return PAGE.encode()
        raise urllib.error.HTTPError(url, 403 if "shy.org" in url else 404, "", {}, None)
    monkeypatch.setattr(web_get, "get", get)
    monkeypatch.setattr(reading.figures, "get", lambda url, **k: get(url))
    return {"asked": asked, "down": down, "dir": cli.parent}


def wait(client, rid):
    for _ in range(100):
        r = client.get(f"{V}/rooms/{rid}").json()
        if r["state"] != "working":
            return r
        threading.Event().wait(.05)      # sleep is switched off in these tests
    raise AssertionError(r)


def open_room(client, **k):
    r = client.post(V + "/rooms", json={"name": "Voxel worlds", **k})
    assert r.status_code == 201
    return r.json()["id"]


def test_search_by_topic(client, world):
    """@relation(R-ROOM-2, scope=function)"""
    found, failed = library.gather(["voxel worlds"], [{"title": "", "url": "https://good.org/noise", "why": "clear"}, {"title": "Gone", "url": "https://good.org/gone"}, {"title": "Shy", "url": "https://shy.org/a"}, {"url": "file:///etc/passwd"}, "x"])
    assert not failed and set(found) == {"arxiv:2001.00001", "url:good.org/noise", "url:shy.org/a", "url:old.org/voxel", "url:en.wikipedia.org/wiki/Voxel", "url:doi.org/10.1/x"}
    p = found["arxiv:2001.00001"]
    assert p["facts"] == {"citations": 70, "upvotes": 12} and p["kind"] == "arxiv" and p["body"] == "We make voxels."       # one paper from four places
    n = found["url:good.org/noise"]
    assert n["published"] == "2019-05-06" and n["image_url"] == "https://good.org/p.png" and n["body"].startswith("Noise makes hills & it")
    assert found["url:shy.org/a"]["facts"] == {"unchecked": True} and found["url:doi.org/10.1/x"]["facts"]["closed"]
    assert found["url:old.org/voxel"]["discussion"]["comments"] == 77


def test_room_is_built_and_grows(client, world):
    """@relation(R-ROOM-1, R-ROOM-3, R-ROOM-4, scope=function)"""
    rid = open_room(client, goal="I build a game")
    r = wait(client, rid)
    seen = json.loads((world["dir"] / "seen.json").read_text())
    args = seen["args"]
    assert args[args.index("--tools") + 1] == "" and "--allowedTools" not in args       # the choice has no tools, only the search has one
    assert r["state"] == "ready" and r["chosen"] and not r["error"] and r["intro"] == "It is about worlds. x" and r["missing"] == "Sound."
    assert [p["title"] for p in r["parts"]] == ["Start here"] and len(r["parts"][0]["items"]) == 3 and "url:good.org/gone" not in str(r)
    i = r["items"][0]
    assert i["room"]["why"].startswith("Because of") and i["mark"] == rooms.mark_of(i["key"])
    first = [k for p in r["parts"] for k in p["items"]]
    assert client.post(f"{V}/rooms/{rid}/more", json={"text": "rivers"}).status_code == 202
    r = wait(client, rid)
    assert [p["title"] for p in r["parts"]] == ["Start here", "Rivers"] and r["parts"][0]["items"] == first and not set(first) & set(r["parts"][1]["items"]) and r["questions"] == ["Why noise?"]
    q = json.loads((world["dir"] / "seen.json").read_text())["content"][-1]["text"]
    assert "I build a game" in q and "- Start here: " in q and "rivers" in q
    l = client.get(V + "/rooms").json()
    assert l[0]["items"] == len(r["items"]) and client.get(V + "/newsroom").json()["items"] == []       # rooms do not fill the daily newsroom
    assert not any(s["id"].startswith("room") for s in client.get(V + "/sources").json()["sources"])


def test_items_of_a_room_are_kept(client, world, net):
    """@relation(R-ROOM-5, scope=function)"""
    rid = open_room(client)
    r = wait(client, rid)
    k = r["items"][0]["key"]
    client.patch(V + "/state", json={"changes": {k: {"star": True, "done": True}}})
    n = client.get(V + "/newsroom").json()
    assert [i["key"] for i in n["kept"]] == [k] and client.get(V + "/rooms").json()[0]["done"] == 1
    with db.pool.connection() as c:
        c.execute("update item set first_seen = current_date - 100")
    net["codrops"] = [P("A voxel town", "https://c/1"), P("Terrain", "https://c/2")]
    fetch.fetch_all()
    r = client.get(f"{V}/rooms/{rid}").json()
    assert len(r["items"]) == 3 and set(r["fresh"]) == {"url:c/1", "url:c/2"}                    # the daily fetch brings news into the room
    client.delete(f"{V}/rooms/{rid}")
    assert client.get(f"{V}/rooms/{rid}").status_code == 404 and client.get(V + "/rooms").json() == []
    assert [i["key"] for i in client.get(V + "/newsroom").json()["kept"]] == [k]                  # the star survives


def test_without_claude(client, world):
    """@relation(R-ROOM-6, scope=function)"""
    settings.AI_SECRET.write_text("")
    r = wait(client, open_room(client))
    assert r["state"] == "ready" and not r["chosen"] and "No model is connected" in r["error"] and [p["title"] for p in r["parts"]] == ["Articles that readers valued", "Papers that others cite most"]
    settings.AI_SECRET.write_text("sk-ant-oat01-test")
    assert client.post(f"{V}/rooms/{r['id']}/more", json={}).status_code == 202
    assert wait(client, r["id"])["chosen"]
    r = wait(client, open_room(client, goal="unreadable"))
    assert r["state"] == "ready" and "could not be read" in r["error"]
    settings.AI_SECRET.write_text("")
    world["down"] |= {"openalex", "huggingface", "arxiv", "algolia", "wikipedia"}
    r = wait(client, open_room(client))
    assert r["state"] == "failed" and r["items"] == []


def test_one_service_fails(client, world):
    """@relation(R-ROOM-6, scope=function)"""
    world["down"].add("openalex")
    found, failed = library.gather(["voxel worlds"], [])
    assert failed == ["OpenAlex"] and "arxiv:2001.00001" in found


def test_restart_and_input(client, world):
    with db.pool.connection() as c:
        c.execute("insert into room (name) values ('half')")
    rooms.wake()
    r = client.get(V + "/rooms").json()[0]
    assert r["state"] == "failed" and "restarted" in r["error"]
    assert client.post(V + "/rooms", json={"name": " "}).status_code == 422 and client.post(f"{V}/rooms/999/more", json={}).status_code == 409


def test_chat_in_a_room(client, world):
    """@relation(R-ROOM-7, scope=function)"""
    rid = open_room(client)
    r = wait(client, rid)
    t = client.post(V + "/ask", params={"key": f"room:{rid}"}, json={"text": ""}).text
    assert '"done"' in t
    seen = json.loads((world["dir"] / "seen.json").read_text())
    docs = [b for b in seen["content"] if b["type"] == "document"]
    assert "READING ROOM: Voxel worlds" in docs[0]["source"]["data"] and all(f"[[{i['mark']}]]" in docs[0]["source"]["data"] for i in r["items"])
    assert any("Noise makes hills" in d["source"]["data"] for d in docs[1:]) and "350 words" in seen["content"][-1]["text"]
    assert "This conversation is about one topic" in " ".join(seen["args"])
    c = client.get(V + "/ask", params={"key": f"room:{rid}"}).json()
    assert c["messages"][0]["parts"][0]["text"] == rooms.FIRST_SHOWN
    client.delete(f"{V}/rooms/{rid}")
    assert client.get(V + "/ask", params={"key": f"room:{rid}"}).json()["messages"] == []


def test_json_in_an_answer():
    assert rooms.last_json('x {"a": 1} y ```{"b": {"c": "}"}}```') == {"b": {"c": "}"}}
    with pytest.raises(ValueError):
        rooms.last_json("{nothing")
    assert arxiv.OWN


def test_marks_differ():   # with five characters these two were the same
    assert rooms.mark_of("url:example.org/290") != rooms.mark_of("url:example.org/1824")


@pytest.fixture()
def prices(world, monkeypatch):
    """A service with open data. Its last value can be changed."""
    now, old = {"close": [None, *range(500), 512.123456789], "calls": 0}, web_get.get

    def get(url, **k):
        if url == "https://data.org/price.json":
            now["calls"] += 1
            return json.dumps({"unit": "EUR </script>", "close": now["close"]}).encode()
        return old(url, **k)
    monkeypatch.setattr(web_get, "get", get)
    return now


def drawn(client, rid):
    for _ in range(100):
        r = client.get(f"{V}/rooms/{rid}").json()
        if r["state"] != "working" and all(x["state"] != "working" for x in r["exhibits"]):
            return r
        threading.Event().wait(.05)
    raise AssertionError(r)


def test_free_form_with_an_exhibit_of_live_data(client, world, prices, monkeypatch):
    """@relation(R-ROOM-3, R-ROOM-8, R-ROOM-9, scope=function)"""
    rid = open_room(client)
    r = drawn(client, rid)
    p, x = r["parts"][0], r["exhibits"]
    assert [next(iter(b)) for b in p["blocks"]] == ["text", "exhibit", "item", "item", "item"] and p["blocks"][0]["text"] == "Look at the <b>noise</b> first." and p["blocks"][1]["exhibit"] == x[0]["id"]
    assert [d["name"] for d in r["data"]] == ["Price"] and r["data"][0]["source"] == "data.org" and len(x) == 1 and x[0]["state"] == "ready" and r["finds"] == []
    seen = json.loads((world["dir"] / "seen-exhibit.json").read_text())["content"][-1]["text"]
    assert "list of 400" in seen and "highest 512.123" in seen and "A line over time." in seen
    h = client.get(f"{V}/rooms/{rid}/exhibits/{x[0]['id']}").json()["html"]
    data = json.loads(h.split("const DATA = ")[1].split("</script>")[0])
    assert len(data[0]["data"]["close"]) == 400 and data[0]["data"]["close"][-1] == 512.123 and data[0]["data"]["close"][0] is None and data[0]["source"] == "data.org" and h.count("</script>") == 2
    prices["close"][-1] = 7
    with db.pool.connection() as c:
        c.execute("update room_data set fetched_at = now() - interval '1 day'")
    exhibits._tried.clear()
    client.get(f"{V}/rooms/{rid}")
    for _ in range(100):      # old data is read again, the drawing stays
        n = client.get(f"{V}/rooms/{rid}").json()["exhibits"][0]
        if n["version"] != x[0]["version"]:
            break
        threading.Event().wait(.05)
    assert '7]' in client.get(f"{V}/rooms/{rid}/exhibits/{n['id']}").json()["html"] and prices["calls"] == 2
    docs = rooms.documents(rid)
    assert "DATA, read on" in docs[0]["body"] and "last 7" in docs[0]["body"] and "- The price: A line over time." in docs[0]["body"] and "Look at the <b>noise</b> first." in docs[0]["body"]
    monkeypatch.setattr(exhibits.llm, "ask", lambda *a, **k: iter([exhibits.llm.Text("sorry"), exhibits.llm.End("m", "", 0)]))
    assert client.post(f"{V}/rooms/{rid}/exhibits/{n['id']}/again", json={"fault": "x is not defined"}).status_code == 202
    assert drawn(client, rid)["exhibits"][0]["state"] == "failed" and client.get(f"{V}/rooms/{rid}/exhibits/{n['id']}").status_code == 404
    assert client.post(f"{V}/rooms/{rid + 1}/exhibits/{n['id']}/again", json={}).status_code == 409


def test_data_of_all_forms():
    """@relation(R-ROOM-8, scope=function)"""
    c = json.loads(exhibits.compact(b"\xef\xbb\xbfYear,Share\n2020,1.5\n2021,\n2022,3e2\n"))
    assert c == {"columns": ["Year", "Share"], "rows": [[2020, 1.5], [2021, None], [2022, 300.0]]}
    long = json.loads(exhibits.compact(json.dumps({"t": list(range(3000)), "v": [x * 2 for x in range(3000)]}).encode()))
    assert len(long["t"]) == 400 and all(v == 2 * t for t, v in zip(long["t"], long["v"], strict=True)) and long["t"][-1] == 2999      # columns still belong together
    for bad in (b"<html>no</html>", b"Not found", b"[]", b'"x"', b'{"a": NaN}'):
        with pytest.raises(ValueError):
            exhibits.compact(bad)
    assert len(exhibits.services()) >= 5 and "SYMBOL" in exhibits.advice()


def test_parts_appear_one_after_the_other():
    """@relation(R-ROOM-1, scope=function)"""
    got, at, text = [], 0, ""
    for t in ('Well: {"intro": "a {b', '} c"}\n{"part"', ': "x", "blocks": [{"text": "}"}]}', '\n{"questions": ['):
        text += t
        at = rooms.pieces(text, at, got.append)
    assert got == [{"intro": "a {b} c"}, {"part": "x", "blocks": [{"text": "}"}]}]
