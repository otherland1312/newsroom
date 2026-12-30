"""Summaries and questions (R-ASK), through the real library, against a simulated Claude."""
import json
import subprocess
import threading

import pytest
from fake_claude import seen, serve
from newsroom import ask, db, fetch, figures, reading, settings, web_get
from test_background import P, V, hn
from test_figures import make_pdf

KEY = "sk-test-SECRET-KEY"
ARTICLE = ("<html><head><title>T</title></head><body><nav>Menu</nav><article><h1>Title</h1><p>We <a href='/x'>measured</a> it.</p><p>" + "The agent passed the test. " * 200 + "</p></article><footer>Imprint</footer></body></html>").encode()
TALK = json.dumps({"children": [{"author": "ann", "text": "<p>Weak evidence.</p>", "children": [{"author": "bob", "text": "I agree", "children": []}]}, {"author": None, "text": None, "children": []}]}).encode()


@pytest.fixture()
def claude(client, net, monkeypatch, tmp_path):
    s = serve()
    threading.Thread(target=s.serve_forever, daemon=True).start()
    (tmp_path / "key").write_text(KEY + "\n")
    seen.clear()
    monkeypatch.setattr(settings, "AI_SECRET", tmp_path / "key")
    monkeypatch.setattr(settings, "AI_URL", f"http://127.0.0.1:{s.server_port}")
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    monkeypatch.setattr(figures, "ARXIV_WAIT", 0)
    monkeypatch.setattr(ask, "pool", db.pool)
    pages = {"https://hamel.dev/1": ARTICLE, "https://arxiv.org/pdf/2612.00001": make_pdf(), "https://hn.algolia.com/api/v1/items/1": TALK,
             "https://huggingface.co/a/b/raw/main/README.md": b"# Model\n" + b"It is a small model. " * 20}

    def get(url, **k):
        if url not in pages:
            raise OSError("404")
        return pages[url]
    monkeypatch.setattr(web_get, "get", get)
    net["hamel"] = [P("Post", "https://hamel.dev/1", body="Only the teaser.")]
    net["hn"] = [hn("Post", "https://hamel.dev/1")]
    net["hf"] = [P("Paper", "https://huggingface.co/papers/2612.00001", body="abstract", data={"votes": 9, "trending": True})]
    net["hf-models"] = [P("b", "https://huggingface.co/a/b", data={"votes": 900, "rank": 1, "task": "", "licence": "", "downloads": 1})]
    fetch.fetch_all()
    yield pages
    s.shutdown()


def say(client, key, text=""):
    r = client.post(V + "/ask", params={"key": key}, json={"text": text})
    return r.status_code, [json.loads(x[6:]) for x in r.text.split("\n\n") if x] if r.status_code == 200 else r.json()


POST = "url:hamel.dev/1"


def test_summary_and_question(client, claude):
    """@relation(R-ASK-1, R-ASK-2, R-ASK-3, R-ASK-4, R-ASK-5, scope=function)"""
    code, ev = say(client, POST)
    assert code == 200 and ev[-1]["event"] == "done"
    docs = seen[0]["messages"][0]["content"]
    assert docs[0]["source"]["data"].startswith("Title\n\nWe measured it.\n\nThe agent passed") and "Menu" not in docs[0]["source"]["data"]
    assert "ann: Weak evidence.\n\n  bob: I agree" in docs[1]["source"]["data"]
    assert "cache_control" in docs[1] and docs[0]["citations"] == {"enabled": True} and "about 200 words" in docs[-1]["text"]
    say(client, POST, "How do they know?")
    m = seen[1]["messages"]
    assert [x["role"] for x in m] == ["user", "assistant", "user"] and m[2]["content"] == "How do they know?" and "a cited claim" in m[1]["content"]
    assert m[0] == seen[0]["messages"][0]                       # the same start, so that the cache is used
    t = client.get(V + "/ask", params={"key": POST}).json()
    assert [x["role"] for x in t["messages"]] == ["reader", "model"] * 2 and t["messages"][0]["parts"][0]["text"] == "Summarise this for me."
    quote = [q for p in t["messages"][1]["parts"] for q in p["quotes"]]
    assert quote[0]["text"].startswith("Title We measured it.") and [r["title"] for r in t["read"]] == ["Post", "Discussion on Hacker News"]
    assert next(i for i in client.get(V + "/newsroom").json()["items"] if i["key"] == POST)["talked"]
    client.delete(V + "/ask", params={"key": POST})
    assert client.get(V + "/ask", params={"key": POST}).json()["messages"] == []


def test_paper_is_read_as_pdf_with_pages(client, claude):
    """@relation(R-ASK-3, R-ASK-4, scope=function)"""
    _, ev = say(client, "arxiv:2612.00001")
    d = seen[0]["messages"][0]["content"][0]
    assert d["source"]["media_type"] == "application/pdf" and [e["quote"]["page"] for e in ev if e["event"] == "quote"] == [3]
    say(client, "url:huggingface.co/a/b")
    assert "small model" in seen[1]["messages"][0]["content"][0]["source"]["data"]


def test_says_when_only_a_part_was_read(client, claude):
    """@relation(R-ASK-3, scope=function)"""
    claude["https://hamel.dev/1"] = b"<html><body><article><p>" + b"Subscribe to read. " * 10 + b"</p></article></body></html>"
    say(client, POST)
    assert client.get(V + "/ask", params={"key": POST}).json()["read"][0]["note"] == "Only a short part of the text is public."
    assert reading.collect({"key": "yt:1", "kind": "video", "title": "V", "url": "https://y", "body": "word " * 50, "discussion": None})[0]["note"]


def test_cut_feed_text_is_not_preferred(client, claude):
    """@relation(R-ASK-3, scope=function)"""
    claude["https://x.org/l"] = b"<html><body><article>" + b"<p>A long sentence of the page.</p>" * 750 + b"<p>THE END</p></article></body></html>"
    assert reading.page("https://x.org/l", "T", "word " * 3999 + "…")["body"].endswith("THE END")


def test_cost_and_limit(client, claude, monkeypatch):
    """@relation(R-ASK-6, scope=function)"""
    assert seen == []                                            # fetching asked nothing
    say(client, POST)
    s = client.get(V + "/ask", params={"key": POST}).json()
    assert s["messages"][1]["cost"] == pytest.approx(0.064) and s["spent"] == pytest.approx(0.064)      # 1000 x 4 + 10000 x 5 + 500 x 20 per million
    monkeypatch.setattr(settings, "AI_LIMIT", 0.05)
    client.delete(V + "/ask", params={"key": POST})
    code, r = say(client, POST)
    assert code == 402 and "limit" in r["detail"] and len(seen) == 1


def test_errors_are_plain(client, claude, monkeypatch):
    assert say(client, POST, "wrong key")[1][-1]["text"].startswith("Claude does not accept the key")
    assert client.get(V + "/ask", params={"key": POST}).json()["messages"] == []
    assert say(client, POST, "please refuse")[1][-1]["stopped"]
    assert say(client, "url:nothing")[0] == 404
    del claude["https://arxiv.org/pdf/2612.00001"]
    assert "source could not be read" in say(client, "arxiv:2612.00001")[1][-1]["text"]
    monkeypatch.setattr(settings, "AI_SECRET", settings.ROOT / "nothing")
    assert say(client, POST)[0] == 409 and client.get(V + "/ask", params={"key": POST}).json()["connected"] is False


def test_conversation_keeps_the_item(client, claude, net):
    """@relation(R-ASK-5, scope=function)"""
    say(client, POST)
    with db.pool.connection() as c:
        c.execute("update item set first_seen = current_date - 90")
        c.execute("update place set published = current_date - 90")
    net.clear()
    fetch.fetch_all()
    assert [i["key"] for i in client.get(V + "/newsroom").json()["items"]] == [POST]


def test_key_stays_on_the_server(client, claude, caplog):
    """@relation(R-ASK-7, scope=function)"""
    say(client, POST)
    say(client, POST, "wrong key")
    assert seen[0]["key"] == KEY
    dump = subprocess.run(["docker", "exec", "newsroom-test-db", "pg_dump", "-U", "newsroom", "newsroom"], capture_output=True, text=True, check=True).stdout
    for text in (dump, caplog.text, client.get(V + "/ask", params={"key": POST}).text, client.get(V + "/newsroom").text, client.get("/health").text):
        assert KEY not in text


# ---------- through Claude Code, with a token of the reader's plan ----------

@pytest.fixture()
def plan(claude, monkeypatch, tmp_path):
    from pathlib import Path
    (tmp_path / "key").write_text("sk-ant-oat01-SECRET-TOKEN\n")
    monkeypatch.setattr(settings, "AI_CLI", str(Path(__file__).with_name("fake_claude_code.py")))
    monkeypatch.setenv("PATH", f"{tmp_path}:/usr/bin:/bin")
    monkeypatch.setenv("NEWSROOM_PRIVATE", "x")
    monkeypatch.setattr(ask.llm.services()["claude_code"], "_used", {})
    return lambda: json.loads((tmp_path / "seen.json").read_text())


def test_plan_answers_with_quotes(client, plan):
    """@relation(R-ASK-1, R-ASK-2, R-ASK-4, R-ASK-6, scope=function)"""
    _, ev = say(client, "arxiv:2612.00001")
    assert ev[-1]["event"] == "done" and [e["quote"]["page"] for e in ev if e["event"] == "quote"] == [3]
    first = plan()
    assert first["content"][0]["source"]["media_type"] == "application/pdf" and first["content"][0]["cache_control"]["ttl"] == "1h"
    say(client, "arxiv:2612.00001", "And why?")
    second = plan()["content"]
    assert second[0] == first["content"][0] and "YOU: It says this" in second[-2]["text"] and second[-1]["text"] == "And why?"
    t = client.get(V + "/ask", params={"key": "arxiv:2612.00001"}).json()
    assert t["plan"] and t["used"]["percent"] == 94 and t["spent"] == 0 and len(t["messages"]) == 4 and seen == []


def test_plan_gets_only_the_search_and_no_secrets(client, plan):
    """@relation(R-ASK-7, scope=function)"""
    from pathlib import Path
    say(client, POST)
    s = plan()
    a = s["args"]
    assert a[a.index("--tools") + 1:a.index("--tools") + 5] == ["WebSearch", "--allowedTools", "WebSearch", "--strict-mcp-config"] and "--strict-mcp-config" in a and "SECRET-TOKEN" not in " ".join(a)
    assert set(s["env"]) <= {"HOME", "PATH", "LANG", "LC_CTYPE", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "DISABLE_AUTOUPDATER"}
    assert not Path(s["cwd"]).exists()


def test_plan_errors_are_plain(client, plan, monkeypatch, caplog):
    assert "does not accept the token" in say(client, POST, "bad token")[1][-1]["text"]
    assert "limit of your Claude plan is reached" in say(client, POST, "limit")[1][-1]["text"]
    assert "could not answer" in say(client, POST, "crash")[1][-1]["text"] and "SECRET-TOKEN" not in caplog.text
    assert client.get(V + "/ask", params={"key": POST}).json()["messages"] == []
    monkeypatch.setattr(settings, "AI_LIMIT", 0)      # dollars do not matter with the plan
    assert say(client, POST)[1][-1]["event"] == "done"


def test_search_on_the_web(client, claude):
    """@relation(R-ASK-12, scope=function)"""
    _, ev = say(client, POST, "Please look it up")
    assert [t["name"] for t in seen[0]["tools"]] == ["web_search"] and seen[0]["tools"][0]["max_uses"] == 5
    assert "Searching the web for “agent benchmark”" in [e.get("text") for e in ev if e["event"] == "state"]
    m = client.get(V + "/ask", params={"key": POST}).json()["messages"][-1]
    assert "".join(p["text"] for p in m["parts"]).startswith("I will look.\n\nSomeone else") and m["cost"] > 0.01
    assert m["parts"][-1]["quotes"][0]["url"] == "https://www.good.org/a" and m["parts"][-1]["quotes"][0]["title"] == "Good page"


def test_plan_searches_on_the_web(client, plan):
    """@relation(R-ASK-12, scope=function)"""
    _, ev = say(client, POST, "Please look it up")
    assert "Searching the web for “agents”" in [e.get("text") for e in ev if e["event"] == "state"] and ev[-1]["event"] == "done" and ev[-1]["stopped"] == ""
    assert "".join(p["text"] for p in client.get(V + "/ask", params={"key": POST}).json()["messages"][-1]["parts"]) == "I will look.\n\nIt says this"
