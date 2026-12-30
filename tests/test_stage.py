"""The stage (R-ASK-10): Claude and the reader show each other things."""
import base64
import io
import json

from fake_claude import seen
from newsroom import api, settings, stage
from PIL import Image
from test_ask import POST, claude, plan, say   # noqa: F401
from test_background import V

PAPER = "arxiv:2612.00001"


def png(color="red", size=(2000, 1000)):
    out = io.BytesIO()
    im = Image.new("RGB", size, color)
    im.save(out, "PNG", pnginfo=None)
    return base64.b64encode(out.getvalue()).decode()


def show(client, key, text, *things):
    r = client.post(V + "/ask", params={"key": key}, json={"text": text, "shown": list(things)})
    return r.status_code, [json.loads(x[6:]) for x in r.text.split("\n\n") if x] if r.status_code == 200 else r.json()


def test_reader_shows_things(client, claude):   # noqa: F811
    """@relation(R-ASK-10, R-ASK-11, scope=function)"""
    status, ev = show(client, POST, "What is this?", {"label": "my sketch", "picture": png()}, {"label": "a passage", "text": "The agent passed."})
    assert status == 200 and ev[-1]["event"] == "done"
    c = seen[0]["messages"][-1]["content"]
    pic = next(b for b in c if b["type"] == "image")
    im = Image.open(io.BytesIO(base64.b64decode(pic["source"]["data"])))
    assert im.format == "WEBP" and im.width == 1500 and c[-1]["text"] == "What is this?" and "<shown>\nThe agent passed.\n</shown>" in c[-2]["text"]
    q = client.get(V + "/ask", params={"key": POST}).json()["messages"][0]["parts"][0]
    n = q["shown"][0]["id"]
    assert q["text"] == "What is this?" and q["shown"][1] == {"label": "a passage", "text": "The agent passed."} and f"I show you picture {n}: my sketch" in json.dumps(c)
    assert client.get(f"{V}/shown/{n}").headers["content-type"] == "image/webp"
    say(client, POST, "And now?")      # Claude still sees it later
    assert seen[1]["messages"][0] == seen[0]["messages"][0]
    show(client, POST, "", {"label": "only this", "text": "x"})
    assert seen[2]["messages"][-1]["content"][-1]["text"] == "Look at this."
    client.delete(V + "/ask", params={"key": POST})
    assert client.get(f"{V}/shown/{n}").status_code == 404


def test_only_pictures(client, claude):   # noqa: F811
    """@relation(R-ASK-11, scope=function)"""
    status, e = show(client, POST, "?", {"label": "x", "picture": base64.b64encode(b"<svg onload=1>").decode()})
    assert status == 422 and "cannot be read" in e["detail"] and seen == []
    assert say(client, POST, "Still works?")[1][-1]["event"] == "done"
    assert show(client, POST, "?", *[{"label": "x", "text": "y"}] * 5)[0] == 422


def test_plan_gets_what_was_shown(client, plan):   # noqa: F811
    """@relation(R-ASK-10, scope=function)"""
    show(client, POST, "First?", {"label": "blue", "picture": png("blue")})
    assert [b["type"] for b in plan()["content"]][-3:] == ["text", "image", "text"]
    show(client, POST, "Second?", {"label": "green", "picture": png("green")})
    c = plan()["content"]
    assert [b["type"] for b in c if b["type"] != "document"].count("image") == 2 and "READER: First?" in json.dumps(c) and c[-1]["text"] == "Second?" and "green" in c[-3]["text"]


def test_pages_of_the_paper(client, claude):   # noqa: F811
    """@relation(R-ASK-10, scope=function)"""
    assert client.get(V + "/page", params={"key": PAPER, "n": 1}).status_code == 404      # nobody has read it yet
    say(client, PAPER)
    r = client.get(V + "/page", params={"key": PAPER, "n": 1})
    assert r.status_code == 200 and Image.open(io.BytesIO(r.content)).width == 1500
    assert [client.get(V + "/page", params={"key": PAPER, "n": n}).status_code for n in (0, 999)] == [404, 404]
    assert "pages that you can show" in json.dumps(seen[0]["messages"][0]["content"]) and "THE STAGE" in seen[0]["system"]


def test_frame_of_the_stage_is_closed(client):
    """@relation(R-ASK-11, scope=function)"""
    p = client.get("/stage.html").headers["content-security-policy"]
    assert "sandbox allow-scripts" in p and "allow-same-origin" not in p and "default-src 'none'" in p and "connect-src" not in p
    assert "unsafe-inline" not in client.get("/").headers["content-security-policy"] and "frame-src 'self'" in api.CSP


def test_discussion_for_the_stage(client, claude, monkeypatch, tmp_path):   # noqa: F811
    """@relation(R-ASK-10, scope=function)"""
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    get = lambda k: client.get(V + "/discussion", params={"key": k})   # noqa: E731
    claude["https://hn.algolia.com/api/v1/items/1"] = json.dumps({"title": "T", "points": 5, "author": "ann", "children": [
        {"id": 2, "author": None, "text": None, "children": [{"id": 3, "author": "bob", "created_at": "2026-12-01T00:00:00Z", "text": 'I &lt;b&gt; agree <a href="https:&#x2F;&#x2F;x.org&#x2F;long" rel="nofollow">https:&#x2F;&#x2F;x.or...</a><p><pre><code>  a\n    b</code></pre><script>1</script>', "children": []}]},
        {"id": 4, "author": None, "text": None, "children": []}]}).encode()
    d = get(POST).json()
    assert d["count"] == 1 and len(d["comments"]) == 1 and d["comments"][0]["by"] == "" and d["comments"][0]["answers"] == 1
    assert d["comments"][0]["below"][0]["text"] == [["text", "I <b> agree https://x.org/long"], ["code", "  a\n    b"]]
    del claude["https://hn.algolia.com/api/v1/items/1"]
    monkeypatch.setattr(stage, "FRESH", 0)
    assert get(POST).json() == d      # without an answer, the last one stays
    (tmp_path / "talk-1.json").unlink()
    assert get(POST).status_code == 502 and get(PAPER).status_code == 404
    say(client, POST)
    say(client, PAPER)
    has = ["discussion on Hacker News with about" in json.dumps(s["messages"][0]["content"]) for s in seen]
    assert has == [True, False]
