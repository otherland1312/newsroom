"""How many items get into the list of the day, and what is left out (R-CORE-2, R-INT-5, R-INT-6)."""
import datetime as dt

import pytest
from newsroom import choose, fetch, settings

V, SLOTS = "/api/v1", settings.rules()["slots"]
AGE = settings.rules()["max_age"]


def item(n, kind="article", score=6, topics=("agents",), source=None, blocked=False):
    return {"key": f"{kind}{n}", "kind": kind, "score": score, "topics": list(topics), "title_topics": list(topics), "source_id": source or f"{kind}-{n}",
            "blocked": blocked, "age": 0, "published": "2026-12-27"}


def many(kinds=("news", "hf", "arxiv", "model", "article", "substack", "video", "hn"), n=20, **k):
    return [item(i, kind, **k) for kind in kinds for i in range(n)]


@pytest.mark.parametrize("n", [5, 10, 15, 20, 40])
def test_the_number_is_exact(n):
    """@relation(R-CORE-2, scope=function)"""
    assert sum(s["n"] for s in choose.shares(SLOTS, n)) == n
    assert len(choose.pick(many(), SLOTS, set(), AGE, 5, (), n)) == n


@pytest.mark.parametrize("n", [5, 15])
def test_strong_interests_replace_the_weakest(n):
    """More interests than places left must not make the list longer.

    @relation(R-CORE-2, R-INT-3, scope=function)
    """
    strong = [f"strong {k}" for k in range(4)]
    items = many(score=8) + [item(90 + k, score=5, topics=[t]) for k, t in enumerate(strong)]
    got = choose.pick(items, SLOTS, set(), AGE, 5, strong, n)
    assert len(got) == n and all(f"article{90 + k}" in got for k in range(4))


def test_only_strong_items_do_not_push_each_other_out():
    strong = [f"s{k}" for k in range(8)]
    got = choose.pick([item(k, score=6, topics=[t]) for k, t in enumerate(strong)], SLOTS, set(), AGE, 5, strong, 5)
    assert len(got) == 5 == len(set(got))


def test_a_quiet_day_stays_short():
    assert len(choose.pick(many(("article",), 3), SLOTS, set(), AGE, 5, (), 15)) == 3
    assert choose.pick(many(score=2), SLOTS, set(), AGE, 5, (), 15) == []


def test_free_places_go_to_the_best_others():
    got = choose.pick(many(("article", "video"), 20, score=8), SLOTS, set(), AGE, 5, (), 15)
    assert 5 < len(got) <= 10      # not more than twice the usual number of one kind


def P(title, url, **k):
    return {"title": title, "url": url, "published": dt.date.today().isoformat(), "author": "", "body": "", "image_url": "", "data": {}, **k}


def test_number_of_picks(client, net):
    """@relation(R-INT-5, scope=function)"""
    assert client.get(V + "/preference").json()["picks"] == 15
    client.patch(V + "/preference", json={"picks": 5})
    for s in ("hamel", "metr", "interconnects"):
        net[s] = [P(f"Agent evals {s} {n}", f"https://{s}.example.org/{n}") for n in range(3)]
    net["hf"] = [P(f"Agent paper {n}", f"https://huggingface.co/papers/2612.0000{n}", data={"votes": 90, "trending": False}) for n in range(9)]
    fetch.fetch_all()
    first = client.get(V + "/newsroom").json()["today"]
    assert len(first) == 5
    client.patch(V + "/preference", json={"picks": 10})
    more = client.get(V + "/newsroom").json()["today"]
    assert more[:5] == first and 5 < len(more) <= 10       # the first ones stay where they are
    client.patch(V + "/preference", json={"picks": 5})
    assert client.get(V + "/newsroom").json()["today"] == more      # fewer: from tomorrow
    n = len(more)
    added = client.post(V + "/today/more", json={}).json()["added"]
    longer = client.get(V + "/newsroom").json()["today"]
    assert longer[:n] == more and len(longer) == n + added and added <= 5 and client.get(V + "/preference").json()["picks"] == 5      # only today
    for bad in ({"picks": 4}, {"picks": 41}, {}, {"x": 1}):
        assert client.patch(V + "/preference", json=bad).status_code == 422


def test_words_to_leave_out(client, net):
    """@relation(R-INT-6, scope=function)"""
    net["hf"] = [P("Agents for medical records", "https://huggingface.co/papers/2612.00001", data={"votes": 90, "trending": False}),
                 P("Agents that drive: driving in a 3D world", "https://huggingface.co/papers/2612.00002", data={"votes": 90, "trending": False})]
    fetch.fetch_all()

    def look():
        d = client.get(V + "/newsroom").json()
        return {i["title"].split()[2]: ([r["word"] for r in i["reasons"] if r["code"] == "applied_field"], i["blocked"]) for i in d["items"]}
    assert look() == {"medical": (["medical"], True), "drive:": ([], False)}       # a strong interest in the title counts more
    client.patch(V + "/preference", json={"avoid": []})
    assert look()["medical"] == ([], False)
    client.patch(V + "/preference", json={"avoid": ["record"]})
    assert look()["medical"][0] == ["records"]
