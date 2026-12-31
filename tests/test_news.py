"""AI news in the list of the day: releases first, one story is one item."""
import datetime as dt
import threading

import pytest
from test_background import V, by_key

from newsroom import fetch, figures
from newsroom.sources import news

T = dt.date.today()


def H(outlet, title, **k):
    slug = outlet.lower().replace(" ", "-")
    return {"outlet": outlet, "country": "US", "grp": "ai", "title": title, "url": f"https://{slug}.example.org/{abs(hash(title)) % 10**6}", "body": "", "published": T, **k}


HACK = [H("Bloomberg", "Hacker steals Gemini code from Google vault"), H("Sky News", "Google says hacker stole Gemini code", grp="world"), H("The Verge", "Hacker stole Gemini code, Google says")]
OTHER = [H(f"Paper {n}", t, grp="world") for n, t in enumerate(("Storm closes harbour in Norway", "Election in Peru goes to second round", "Philomena Lee, who inspired a film, dies at 93", "Chef opens bakery with 4 ovens", "Football club sells stadium", "Bridge reopens after repair"))]


@pytest.mark.parametrize("title", ["Introducing Claude Opus 5.6 and Claude Sonnet 5.6", "xAI launches Grok 5", "Grok 5 is here", "Alibaba unveils Qwen-Image-3.5, an image model", "OpenAI releases a new open model"])
def test_a_release_is_recognised(title):
    """@relation(R-CORE-12, scope=function)"""
    assert news.is_release(title)


@pytest.mark.parametrize("title", ["Philomena Lee, who inspired a film, dies at 93", "Anthropic launches office in Berlin", "Claude Opus 5.6 invents rules, users say", "Apple releases iPhone 19"])
def test_what_is_no_release(title):
    assert not news.is_release(title)


def test_one_story_is_one_item():
    """@relation(R-CORE-12, scope=function)"""
    heads = [*HACK, *OTHER, H("The Decoder", "xAI launches Grok 5 with longer memory"), H("Wired", "I asked an AI to plan my garden")]
    got = {s["title"]: s for s in news.choose(heads)}
    assert set(got) == {"Hacker stole Gemini code, Google says", "xAI launches Grok 5 with longer memory"}      # not the paywall, not the single opinion, not the film
    s = got["Hacker stole Gemini code, Google says"]
    assert s["data"]["outlets"] == 3 and not s["data"]["release"] and {o["outlet"] for o in s["data"]["others"]} == {"Bloomberg", "Sky News"}
    again = news.choose(heads, {HACK[0]["url"]})
    assert HACK[0]["url"] in {s["url"] for s in again} and len(again) == 2      # it was an item under this address: it stays that item


def test_the_maker_comes_before_the_outlets():
    """@relation(R-CORE-12, scope=function)"""
    heads = [*OTHER, H("The Decoder", "Anthropic introduces Claude Opus 5.6 model"), H("OpenAI", "How a bakery uses ChatGPT", maker=True), H("Anthropic", "Introducing Claude Opus 5.6", maker=True)]
    got = news.choose(heads)
    assert [s["author"] for s in got] == ["Anthropic"] and got[0]["data"]["release"]


def test_news_stands_in_the_list_of_the_day(client, net):
    """@relation(R-CORE-12, scope=function)"""
    net["ai-news"] = [{**s, "published": T.isoformat()} for s in news.choose([*HACK, *OTHER, H("The Decoder", "xAI launches Grok 5 with longer memory")])]
    fetch.fetch_all()
    d = client.get(V + "/newsroom").json()
    items = by_key(client)
    first = items[d["today"][0]]
    assert first["title"].startswith("xAI launches Grok 5") and first["kind"] == "news" and d["kinds"]["news"]["name"] == "News"
    second = items[d["today"][1]]
    assert {"outlets": 3, "points": 2, "code": "outlets"} in second["reasons"] and {"Bloomberg", "Sky News"} <= {x["name"] for x in second["links"]}


def test_the_headlines_are_loaded_before_the_list_is_fixed(client, monkeypatch):
    """@relation(R-CORE-12, scope=function)"""
    order, stop = [], threading.Event()
    monkeypatch.setattr(fetch.topics, "due", lambda: True)
    monkeypatch.setattr(fetch.topics, "fetch", lambda: order.append("headlines"))
    monkeypatch.setattr(fetch, "fetch_all", lambda only=None: order.append("sources"))
    monkeypatch.setattr(figures, "look_all", stop.set)
    fetch.loop(stop)
    assert order == ["headlines", "sources"]
