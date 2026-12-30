"""Posters that teach the topic of an item (R-POST), and texts that can be read (R-READ)."""
import time

from fake_claude import seen
from conftest import prepared
from newsroom import db, fetch, llm, poster, prepare, reading, settings
from test_ask import KEY, POST, claude, plan   # noqa: F401
from test_background import V, by_key


def ready(client, key=POST):
    for _ in range(1000):      # 20 seconds: a slow computer needs a while to read a PDF
        p = client.get(V + "/poster", params={"key": key}).json()
        if p["state"] != "working":
            return p
        time.sleep(0.02)
    raise AssertionError(p)


def last():
    return seen[-1]


def make(client, key=POST, wish=""):
    """The quick one when there is none, otherwise the full one or a new version."""
    r = client.post(V + "/poster", params={"key": key}, json={"wish": wish})
    return r.status_code, ready(client, key)


def test_poster_is_made_from_the_whole_source(client, claude):   # noqa: F811
    """@relation(R-POST-1, R-POST-2, scope=function)"""
    assert client.get(V + "/poster", params={"key": POST}).json()["state"] == "none" and seen == []      # nothing without the reader
    code, p = make(client)
    assert code == 202 and p["quick"] and len(seen) == 1
    code, p = make(client)
    assert code == 202 and not p["quick"] and p["state"] == "ready" and p["title"] == "How a tested agent works" and p["html"].startswith("<style>") and p["cost"] > 0
    m = last()
    assert "The agent passed the test." in m["messages"][0]["content"][0]["source"]["data"] and "Weak evidence" in str(m["messages"]) and m["output_config"]["effort"] == "high" and m["max_tokens"] > 30000 and not m.get("tools")
    assert by_key(client)[POST]["poster"] and client.get(V + "/ask", params={"key": POST}).json()["messages"] == []      # beside the chat
    make(client, "arxiv:2612.00001")
    make(client, "arxiv:2612.00001")
    assert last()["messages"][0]["content"][0]["source"]["media_type"] == "application/pdf"


def test_poster_is_changed_and_an_old_one_stays_when_that_fails(client, claude):   # noqa: F811
    """@relation(R-POST-3, scope=function)"""
    make(client)
    _, p = make(client, wish="to be about checks")
    assert "check itself" in p["html"] and "test itself" in str(last()["messages"]) and "to be about checks" in str(last()["messages"])
    _, q = make(client, wish="only half of it")
    assert q["state"] == "ready" and q["html"] == p["html"] and "did not finish" in q["error"]
    client.delete(V + "/poster", params={"key": POST})
    assert client.get(V + "/poster", params={"key": POST}).json()["state"] == "none"


def test_poster_errors_are_plain(client, claude, monkeypatch, caplog):   # noqa: F811
    """@relation(R-POST-3, scope=function)"""
    del claude["https://arxiv.org/pdf/2612.00001"]
    _, p = make(client, "arxiv:2612.00001")
    assert p["state"] == "failed" and "could not be read" in p["error"]
    for key, status in (("url:nowhere", 404), ("news:2026-01-01", 422)):
        assert client.post(V + "/poster", params={"key": key}, json={}).status_code == status
    monkeypatch.setattr(settings, "AI_LIMIT", 0)
    assert client.post(V + "/poster", params={"key": POST}, json={}).status_code == 402
    with db.pool.connection() as c:
        c.execute("insert into poster (item_key) values (%s)", [POST])
    monkeypatch.setattr(settings, "AI_LIMIT", 20)
    assert client.post(V + "/poster", params={"key": POST}, json={}).status_code == 409      # one at a time
    poster.wake()
    assert client.get(V + "/poster", params={"key": POST}).json()["state"] == "failed"
    assert KEY not in caplog.text


def test_poster_with_the_plan(client, plan, monkeypatch):   # noqa: F811
    """@relation(R-POST-1, scope=function)"""
    with db.pool.connection() as c:
        c.execute("insert into poster (item_key, state, html, quick) values (%s, 'ready', '<h1>Quick</h1>', true)", [POST])
    _, p = make(client)
    s = plan()
    a = s["args"]
    assert "did not finish" in p["error"]      # this simulated program answers something else
    assert a[a.index("--effort") + 1] == "high" and a[a.index("--tools") + 1] == "" and s["env"]["CLAUDE_CODE_MAX_OUTPUT_TOKENS"] == "60000" and "learning posters" in " ".join(a)


def test_item_with_a_poster_is_kept(client, claude, net):   # noqa: F811
    """@relation(R-POST-3, scope=function)"""
    make(client)
    with db.pool.connection() as c:
        c.execute("update item set first_seen = current_date - 90")
    net.clear()
    fetch.fetch_all()
    with db.pool.connection() as c:
        assert [r["key"] for r in c.execute("select key from item")] == [POST]


def test_steps_are_told():
    """@relation(R-POST-2, scope=function)"""
    assert poster.step_of("thinking") == "" and poster.step_of("<poster title='x'><h1>One") == "Drawing the poster"
    assert poster.step_of("<poster><h1>One</h1><h2>The <b>second</b></h2><h2>Th") == "Drawing “The second”"


PAGE = b"<html><body><nav><h2>Menu</h2><ul><li><a>One</a></li><li>Two</li></ul></nav><article><h1>T</h1><p>First part, long enough to be read.</p><h2>What we did</h2><p>We tested.</p><ul><li><p>one thing</p></li><li>two things</li><li></li></ul><p>" + b"More words here. " * 60 + b"</p></article></body></html>"


def test_text_keeps_its_form(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-READ-1, scope=function)"""
    claude["https://hamel.dev/1"] = PAGE
    t = client.get(V + "/items/text", params={"key": POST, "nice": True}).json()["body"].split("\n\n")
    assert t[1:6] == ["First part, long enough to be read.", "## What we did", "We tested.", "- one thing", "- two things"] and "Menu" not in str(t)
    claude.pop("https://hamel.dev/1")
    assert "## What we did" in client.get(V + "/items/text", params={"key": POST, "nice": True}).json()["body"]      # loaded once
    assert client.get(V + "/items/text", params={"key": POST}).json()["body"] == "Only the teaser."
    assert reading.readable("arxiv:2612.00001") is None


def test_pages_of_a_very_large_pdf_are_seen(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-1, scope=function)"""
    monkeypatch.setattr(reading, "PDF_MOST", 10)
    monkeypatch.setattr(reading, "pdf_text", lambda b: "[page 1]\nWe show a method. " * 20)
    make(client, "arxiv:2612.00001")
    _, p = make(client, "arxiv:2612.00001")
    m = last()["messages"][0]["content"]
    assert p["state"] == "ready" and m[0]["source"]["media_type"] == "text/plain" and sum(b["type"] == "image" for b in m) >= 1 and "pages that you can show" in str(m)
    assert client.get(V + "/page", params={"key": "arxiv:2612.00001", "n": 1}).status_code == 200


def ask_it(client, text):
    r = client.post(V + "/ask", params={"key": POST}, json={"text": text})
    assert r.status_code == 200 and '"done"' in r.text
    return ready(client)


def test_claude_changes_the_poster_in_the_chat(client, claude):   # noqa: F811
    """@relation(R-POST-6, scope=function)"""
    ask_it(client, "What is it about?")
    assert "present_poster" not in str(last()["messages"]) and "<poster wish=" in str(last()["system"])
    _, first = make(client)
    p = ask_it(client, "Please rearrange it")
    assert "Can an agent test itself?" in str(last()["messages"][-1]) and "Try it first" in p["html"] and p["can_go_back"] and len(p["html"]) == len(first["html"]) + 6
    client.post(V + "/poster/back", params={"key": POST}, json={})
    assert client.get(V + "/poster", params={"key": POST}).json()["html"] == first["html"]
    n = len(seen)
    p = ask_it(client, "to be different, a misfit")      # the piece is not there: made anew with the wish
    assert len(seen) == n + 2 and "a misfit" in str(last()["messages"]) and p["state"] == "ready" and p["html"] != first["html"]
    client.delete(V + "/poster", params={"key": POST})
    assert client.post(V + "/poster/back", params={"key": POST}, json={}).status_code == 409


def test_a_change_must_fit_exactly():
    """@relation(R-POST-6, scope=function)"""
    one = "<replace><old>{}</old><new>{}</new></replace>"
    assert poster.changed("<a><b><b>", one.format("<a>", "<c>") + one.format("<c>", "<d>")) == "<d><b><b>"
    assert poster.changed("<a><b><b>", one.format("<b>", "x")) is None and poster.changed("<a>", one.format("", "x")) is None and poster.changed("<a>", one.format("<a>", "")) == ""


def plan_used(monkeypatch, used, about=llm.about):
    monkeypatch.setattr(llm, "about", lambda: {**about(), "used": used})


def test_opening_starts_the_poster_and_says_what_to_take_away(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-7, R-ASK-6, scope=function)"""
    def alone():
        return client.post(V + "/poster", params={"key": POST}, json={"alone": True}).status_code
    plan_used(monkeypatch, {"percent": 90, "window": "week"})
    assert alone() == 429 and seen == []
    plan_used(monkeypatch, None)
    monkeypatch.setattr(poster, "MOST_WAITING", 0)
    assert alone() == 429 and seen == []
    monkeypatch.setattr(poster, "MOST_WAITING", 6)
    assert alone() == 202 and ready(client)["state"] == "ready"
    p = client.get(V + "/poster", params={"key": POST}).json()
    d = p["digest"]
    assert d == "Prepared." and p["quick"] and len(seen) == 1 and seen[0]["output_config"]["effort"] == "low" and "<takeaway>" in str(seen[0]["messages"])
    assert alone() == 409 and len(seen) == 1      # opened again: nothing starts, also not the full one
    client.delete(V + "/poster", params={"key": POST})
    p = client.get(V + "/poster", params={"key": POST}).json()
    assert p["state"] == "none" and p["unwanted"] and p["digest"] == d and alone() == 409      # deleted: not by itself again
    assert make(client)[1]["state"] == "ready" and len(seen) == 2      # but with the button


def test_full_poster_grows_from_the_quick_one_and_can_be_undone(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-8, R-POST-6, scope=function)"""
    _, first = make(client)
    real = poster.draw

    def draw(key, content, effort, *a):      # while the full one is made, the reader changes the quick one in the chat
        poster.from_answer(key, "<poster><replace><old><h2>Try it</h2></old><new><h2>Try it first</h2></new></replace></poster>", "Please rearrange it")
        p = client.get(V + "/poster", params={"key": key}).json()
        assert (p["state"], p["quick"]) == ("working", True) and "Try it first" in p["html"]
        return real(key, content, effort, *a)
    monkeypatch.setattr(poster, "draw", draw)
    _, p = make(client)
    assert p["state"] == "ready" and not p["quick"] and "Try it first" in p["html"] and p["can_go_back"]
    quick, full = [m for m in seen if "learning posters" in str(m["system"])]
    assert "QUICK VERSION" in str(quick["messages"]) and full["output_config"]["effort"] == "high" and "Can an agent test itself?" in str(full["messages"])
    client.post(V + "/poster/back", params={"key": POST}, json={})
    p = client.get(V + "/poster", params={"key": POST}).json()
    assert p["quick"] and "Try it first" in p["html"] and first["html"] != p["html"]      # the quick one, with its change


def test_quick_poster_stays_when_the_full_one_fails(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-8, scope=function)"""
    make(client)

    def draw(*a):
        raise poster.llm.Failed("The limit is reached.")
    monkeypatch.setattr(poster, "draw", draw)
    _, p = make(client)
    assert p["state"] == "ready" and p["quick"] and p["html"] and "limit" in p["error"]


def test_list_of_the_day_is_prepared(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-9, R-ASK-6, scope=function)"""
    def get(key=POST):
        return client.get(V + "/poster", params={"key": key}).json()

    def run(keys):
        monkeypatch.setattr(prepare, "stories", lambda: (keys, [], {}))
        prepare.run()
    prepare._failed.clear()
    run([POST])
    assert seen == []      # a key costs money
    with_plan = {**poster.ask.status(), "plan": True, "paid": False}
    monkeypatch.setattr(poster.ask, "status", lambda: with_plan)
    plan_used(monkeypatch, {"percent": 70, "window": "week"})
    run([POST])
    plan_used(monkeypatch, None)
    monkeypatch.setattr(settings, "AI_PREPARE", False)
    run([POST])
    assert seen == []
    monkeypatch.setattr(settings, "AI_PREPARE", True)
    pdf = claude.pop("https://arxiv.org/pdf/2612.00001")
    run(["arxiv:2612.00001", POST, POST])
    assert get("arxiv:2612.00001")["state"] == "none" and len(seen) == 1 and seen[0]["output_config"]["effort"] == "low" and "<takeaway>" in str(seen[0]["messages"])
    p = get()
    assert (p["state"], p["quick"], p["error"]) == ("ready", True, "") and p["html"] and p["digest"].startswith("Prepared.")
    assert client.post(V + "/poster", params={"key": POST}, json={"alone": True}).status_code == 409 and len(seen) == 1      # opened: it is settled
    _, p = make(client)
    assert not p["quick"] and p["can_go_back"] and len(seen) == 2 and seen[-1]["output_config"]["effort"] == "high" and "quick first version of the poster" in str(seen[-1]["messages"])
    claude["https://arxiv.org/pdf/2612.00001"] = pdf
    run(["arxiv:2612.00001"])
    assert get("arxiv:2612.00001")["quick"]


def test_a_long_paper_is_prepared_from_its_first_part(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-9, scope=function)"""
    monkeypatch.setattr(poster, "LONG", 0)
    monkeypatch.setattr(poster, "PART", 50)
    monkeypatch.setattr(reading, "pdf_text", lambda b: "[page 1] We show a method. " * 20)
    d = poster.light(poster.ask.documents("arxiv:2612.00001")[0])
    assert d["kind"] == "text" and len(d["body"]) == 50 and "first part" in d["note"]
    assert poster.ask.documents("arxiv:2612.00001")[0]["kind"] == "pdf"      # the full poster gets all pages


def test_posters_are_shown_measured_and_made_together(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-10, R-POST-9, scope=function)"""
    def page():
        return client.get(V + "/posters").json()

    def settled():
        prepared()
        return page()
    prepare._failed.clear()
    prepare._now["stopped"] = None
    real = prepare.stories()
    everything = {**real[2], "arxiv:2612.00001": {"title": "A paper", "kind": "arxiv"}}
    monkeypatch.setattr(prepare, "stories", lambda: ([POST], ["arxiv:2612.00001"], everything))
    p = page()
    assert p["prepare"] == "today" and "costs money" in p["held"] and p["held_asked"] == "" and p["typical"]["quick poster"]["n"] == 0
    assert p["missing"] == {"today": {"quick": 1, "full": 1}, "new": {"quick": 1, "full": 1}} and p["signs"] == {}
    prepare.run()
    assert seen == []      # by itself nothing that costs money
    assert client.post(V + "/posters", json={"which": "today"}).status_code == 202
    p = settled()
    assert p["signs"] == {POST: {"have": "quick"}} and p["missing"]["today"] == {"quick": 0, "full": 1} and p["today"][0]["tokens"] == 11500
    assert p["typical"]["quick poster"] == {**p["typical"]["quick poster"], "tokens": 11500, "n": 1}      # 1000 + 10000 read, 500 written
    n = client.get(V + "/newsroom").json()
    assert n["signs"][POST] == {"have": "quick"} and set(n["poster_seconds"]) == {"quick", "full"}
    client.post(V + "/posters", json={"which": "today", "full": True})
    assert settled()["signs"][POST] == {"have": "full"}
    assert client.post(V + "/posters", json={"which": "all"}).status_code == 422


def test_what_waits_is_seen_and_can_be_stopped(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-POST-10, scope=function)"""
    prepare._failed.clear()
    prepare._now["stopped"] = None
    monkeypatch.setattr(settings, "OFFLINE", True)      # nothing starts beside the test
    monkeypatch.setattr(poster.ask, "status", lambda s={**poster.ask.status(), "plan": True, "paid": False}: s)
    plan_used(monkeypatch, {"percent": 20, "window": "week"})
    monkeypatch.setattr(prepare, "stories", lambda: ([POST], ["arxiv:2612.00001"], {}))
    during = []

    def quick(key):
        with db.pool.connection() as c:
            during.append(poster.signs(c))
        prepare.run([POST, "arxiv:2612.00001"])      # pressed again while it runs: nothing twice
        if len(during) == 1:
            prepare.stop()
        poster._set(key, state="ready", html="x", quick=True)
    monkeypatch.setattr(poster, "quick", quick)
    client.patch(V + "/preference", json={"prepare": "new"})
    prepare.run()
    assert len(during) == 1 and during[0][POST]["now"] == "making" and during[0]["arxiv:2612.00001"] == {"have": None, "now": "waiting"}
    assert "stopped it" in prepare.held() and prepare.held(True) == "" and not prepare._now["going"]
    prepare.run()
    assert len(during) == 1      # stopped for today
    client.patch(V + "/preference", json={"prepare_until": 10})
    assert "20%" in prepare.held() and "10%" in prepare.held()      # a new choice counts at once
    client.patch(V + "/preference", json={"prepare_until": 60})
    prepare.run()
    assert len(during) == 2 and not poster.waits
    assert client.patch(V + "/preference", json={"prepare": "always"}).status_code == 422
