"""Every kind of source, from the raw answer of the real service (shortened) to an item on the page (R-CORE-1)."""
import datetime as dt
import json

import pytest
from newsroom import fetch, web_get
from test_background import V, by_key

DAY = (dt.date.today() - dt.timedelta(days=2)).isoformat()
TIME = DAY + "T10:20:30Z"
HN = {"exhaustive": {"nbHits": False}, "hits": [
    {"_tags": ["story"], "author": "someone", "created_at": TIME, "num_comments": 45, "objectID": "510", "points": 400, "title": "Agent evals in practice", "url": "https://example.org/evals"},
    {"_tags": ["story"], "author": "someone", "created_at": TIME, "num_comments": 3, "objectID": "511", "points": 400, "title": "Ask HN: a question without a link", "url": None}]}
PAPERS = [{"paper": {"id": "2612.40001", "authors": [{"_id": "x", "name": f"Author {n}", "hidden": False} for n in range(6)], "publishedAt": DAY + "T00:00:00.000Z",
                     "title": "Agents that\n check their work", "summary": "We test  agents.\n It works.", "upvotes": 31, "githubRepo": "https://github.com/x/y"}, "title": "Agents that check their work"}]
MODELS = [{"_id": "x", "id": "maker/Small-Agent-3B", "author": "maker", "likes": 2114, "downloads": 83905, "tags": ["transformers", "license:apache-2.0"], "pipeline_tag": "text-generation", "createdAt": DAY + "T21:32:05.000Z"},
          {"_id": "y", "id": "other/Small-Agent-3B-GGUF", "likes": 9, "downloads": 5, "tags": ["gguf"], "pipeline_tag": "text-generation", "createdAt": DAY + "T21:32:05.000Z"}]
CARD = "---\nlicense: apache-2.0\n---\n# Small Agent\n\n[Site](https://x.org) short\n\nThis is a small model with **three billion** weights that calls tools and checks what it did before it answers.\n"
ARXIV = f"""<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom"><title>arXiv Query</title><entry><id>http://arxiv.org/abs/2612.40002v3</id>
<title>World models for
  agents</title><updated>{TIME}</updated><link href="https://arxiv.org/abs/2612.40002v3" rel="alternate" type="text/html"/><link href="https://arxiv.org/pdf/2612.40002v3" rel="related" title="pdf"/>
<summary>We build a world model.</summary><published>{TIME}</published><author><name>A B</name></author></entry></feed>"""
VIDEO = f"""<?xml version="1.0" encoding="UTF-8"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<title>A channel</title><published>2013-09-07T08:21:13+00:00</published><entry><id>yt:video:kCc8FmEb1nY</id><title>How I test agents</title><link rel="alternate" href="https://www.youtube.com/watch?v=kCc8FmEb1nY"/>
<author><name>A channel</name></author><published>{TIME}</published><media:group><media:thumbnail url="https://i2.ytimg.com/vi/x/hqdefault.jpg"/><media:description>A walk through agent tests.</media:description></media:group></entry></feed>"""
RSS = """<?xml version="1.0"?><rss xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" version="2.0"><channel><title>A paper</title><item><title><![CDATA[%s]]></title>
<description><![CDATA[Short text.]]></description><link>%s</link><dc:creator><![CDATA[C D]]></dc:creator><pubDate>%s</pubDate><enclosure url="https://example.org/p.png" length="0" type="image/jpeg"/>
<content:encoded><![CDATA[<p>%s</p>]]></content:encoded></item></channel></rss>"""


def answer(url, **k):
    when = dt.date.fromisoformat(DAY).strftime("%a, %d %b %Y 10:20:30 GMT")
    if "algolia" in url:
        return json.dumps(HN).encode()
    if "daily_papers" in url:
        return json.dumps(PAPERS).encode()
    if "/api/models" in url:
        return json.dumps(MODELS).encode()
    if url.endswith("README.md"):
        return CARD.encode()
    if "export.arxiv.org" in url:
        return ARXIV.encode()
    if "youtube.com" in url:
        return VIDEO.encode()
    if "substack" in url or "interconnects" in url:
        return (RSS % ("A letter on agents", "https://letter.substack.com/p/agents", when, "word " * 400)).encode()
    return (RSS % ("A post on agents", "https://blog.example.org/agents", when, "word " * 80)).encode()


@pytest.fixture()
def real(client, monkeypatch):
    monkeypatch.setattr(web_get, "get", answer)
    monkeypatch.setattr("time.sleep", lambda s: None)
    fetch.fetch_all()
    return client


def test_every_source_answers_and_every_kind_is_on_the_page(real):
    """@relation(R-CORE-1, scope=function)"""
    sources = [s for s in real.get(V + "/sources").json()["sources"] if s["enabled"]]
    assert {s["kind"] for s in sources} >= {"arxiv", "hf", "model", "article", "substack", "video", "hn"}
    assert [s["id"] for s in sources if s["last_error"] or not s["last_ok"]] == []
    items = by_key(real)
    assert {i["kind"] for i in items.values()} >= {"arxiv", "hf", "model", "article", "substack", "video", "hn"}


def test_what_an_item_says(real):
    """@relation(R-CORE-1, scope=function)"""
    i = by_key(real)
    paper = i["arxiv:2612.40001"]
    assert paper["title"] == "Agents that check their work" and "and 2 more" in paper["author"] and paper["published"] == DAY
    assert i["arxiv:2612.40002"]["title"] == "World models for agents" and i["arxiv:2612.40002"]["published"] == DAY
    model = next(x for x in i.values() if x["kind"] == "model")
    assert (model["title"], model["author"]) == ("Small-Agent-3B", "maker") and "three billion" in json.dumps(model) and not any("GGUF" in x["title"] for x in i.values())
    story = next(x for x in i.values() if x["kind"] == "hn")
    assert story["discussion"]["url"].endswith("item?id=510") and "45" in json.dumps(story["discussion"]) and not any("Ask HN" in x["title"] for x in i.values())
    assert next(x for x in i.values() if x["kind"] == "video")["title"] == "How I test agents"
