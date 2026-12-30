"""Figures from the source (R-FIG). Stored pages, no internet."""
import time

import pytest
from newsroom import db, fetch, figures, pictures, settings, web_get
from test_background import P, V, hn, image

PAPER = b'''<html><body><nav><img src="/static/arxiv-nav.png"></nav><article>
<figure id="S1.F1"><img src="2612.00001v1/examples.png" alt="Refer to caption"><figcaption>Figure 1: Some examples.</figcaption></figure>
<figure id="S2.F2"><figure><img src="2612.00001v1/a.png"><figcaption>(a)</figcaption></figure><figure><img src="2612.00001v1/b.png"></figure><figure><img src="2612.00001v1/c.png"></figure>
<figcaption>Figure 2: Overview of our method with <math><mi>x</mi><annotation encoding="application/x-tex">\\mathbf{x}</annotation></math> states.</figcaption></figure>
<figure class="ltx_table"><table></table><figcaption>Table 1: Numbers.</figcaption></figure></article></body></html>'''
BLOG = b'''<html><head><meta property="og:image" content="https://b.org/og-image-logo.png"></head><body><header><img src="/logo.png"></header>
<article><img src="/me/avatar.jpg"><p><a href="/img/big/chart.png"><img src="/img/chart.png" alt="Click image to enlarge."></a></p><img src="data:image/gif;base64,R0" data-src="/img/lazy.png" alt="Tokens per second for every model">
<img src="https://img.shields.io/badge/x"><img src="/img/tiny.png" width="20"><script>"<img src='/no.png'>"</script></article>
<a href="/blog/other"><img src="/img/other-article.png" alt="Another article that is not this one"></a>
<div class="featured-research-card"><p>open<div><img src="/img/card.png"></div></div><img src="/img/last.png"></body></html>'''


def names(found):
    return [(u.rsplit("/", 1)[-1], c) for u, c in found]


def test_paper_page():
    """@relation(R-FIG-1, scope=function)"""
    assert names(figures.from_html(PAPER, "https://arxiv.org/html/2612.00001/")) == [
        ("examples.png", "Figure 1: Some examples."), ("a.png", "Figure 2: Overview of our method with x states."), ("b.png", "Figure 2: Overview of our method with x states.")]


def test_paper_addresses(monkeypatch):
    """The addresses inside a page of arXiv count from the folder. This was wrong once, and no paper had figures."""
    seen = []
    monkeypatch.setattr(figures, "get", lambda u, **k: PAPER)
    monkeypatch.setattr(figures, "good", lambda u: seen.append(u) or (800, 500))
    f = figures.candidates({"key": "arxiv:2612.00001", "kind": "hf", "url": "", "image_url": None})
    assert [u for u, _ in f] == [f"https://arxiv.org/html/2612.00001v1/{n}.png" for n in ("a", "examples", "b")]


def test_only_pictures_that_show_something():
    """@relation(R-FIG-2, scope=function)"""
    assert names(figures.from_html(BLOG, "https://b.org/post")) == [("chart.png", ""), ("lazy.png", "Tokens per second for every model"), ("last.png", "")]
    md = "# M\n![Banner](banner.png)\n[![b](https://img.shields.io/x)](y)\n```\n![no](code.png)\n```\n<img width='9' src=\"fig/results.png\">"
    assert [u for u, _ in figures.from_markdown(md, "https://huggingface.co/a/b/resolve/main/")] == ["https://huggingface.co/a/b/resolve/main/banner.png", "https://huggingface.co/a/b/resolve/main/fig/results.png"]


def make_pdf():
    """A small paper: some text, a drawing, and 'Figure 1:' below it."""
    draw = "0.2 0.4 0.8 rg 100 500 180 120 re f 300 500 180 120 re f 280 555 20 4 re f"
    text = "BT /F 11 Tf 100 700 Td (Introduction text of the paper.) Tj ET BT /F 10 Tf 100 480 Td (Figure 1: Overview of the system.) Tj ET"
    s = f"{draw} {text}".encode()
    o = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>", b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>",
         b"<</Length %d>>stream\n%s\nendstream" % (len(s), s), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    b, at = b"%PDF-1.4\n", []
    for n, x in enumerate(o, 1):
        at.append(len(b))
        b += b"%d 0 obj%s endobj\n" % (n, x)
    x = len(b)
    return b + b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % a for a in at) + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % x


def test_figure_from_pdf(monkeypatch, tmp_path):
    """@relation(R-FIG-1, scope=function)"""
    b = make_pdf()
    (url, caption), = figures.from_pdf(b, "https://arxiv.org/pdf/2612.00001")
    assert caption == "Figure 1: Overview of the system."
    monkeypatch.setattr(web_get, "get", lambda u, **k: b)
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    _, w, h = pictures.picture(url)
    assert w > 900 and 2.5 < w / h < 3.2      # the drawing is 380 x 120, the text above and the caption are not in it


@pytest.fixture()
def web(monkeypatch, tmp_path):
    pages, log = {}, []

    def get(url, **k):
        log.append(url)
        if url.endswith((".png", ".jpg")):
            return image(40, 40) if "small" in url else image()
        if url not in pages:
            raise OSError("404")
        return pages[url]
    monkeypatch.setattr(web_get, "get", get)
    monkeypatch.setattr(settings, "CACHE", tmp_path)
    monkeypatch.setattr(figures, "ARXIV_WAIT", 0)
    monkeypatch.setattr(figures, "pool", db.pool)
    monkeypatch.setattr(figures.time, "sleep", lambda s: None)
    return pages, log


def test_every_kind_gets_figures(client, net, web):
    """@relation(R-FIG-4, scope=function)"""
    pages, log = web
    pages |= {"https://arxiv.org/html/2612.00001": PAPER, "https://arxiv.org/pdf/2612.00002": make_pdf(), "https://hamel.dev/1": BLOG, "https://c.org/x": BLOG,
              "https://huggingface.co/a/b/resolve/main/README.md": b"![](small.png) ![](results.png)"}
    net["hf"] = [P(f"Agent paper {n}", f"https://huggingface.co/papers/2612.0000{n}", body="t", data={"votes": 9, "trending": True}) for n in (1, 2, 3)]
    net["hamel"] = [P("Post", "https://hamel.dev/1")]
    net["hn"] = [hn("Story", "https://c.org/x")]
    net["hf-models"] = [P("b", "https://huggingface.co/a/b", data={"votes": 900, "rank": 1, "task": "", "licence": "", "downloads": 1})]
    fetch.fetch_all()
    assert figures.look_all()
    items = {i["key"]: i for i in client.get(V + "/newsroom").json()["items"]}
    n = {k: len(i["figures"]) for k, i in items.items()}
    assert n == {"arxiv:2612.00001": 3, "arxiv:2612.00002": 1, "arxiv:2612.00003": 0, "url:hamel.dev/1": 3, "url:c.org/x": 3, "url:huggingface.co/a/b": 1}
    first = items["arxiv:2612.00001"]["figures"][0]
    assert "Overview" in first["caption"]       # the method comes before the examples
    assert not items["arxiv:2612.00003"]["picture"]
    r = client.get(V + "/picture", params={"key": "arxiv:2612.00002"})
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp"
    assert client.get(V + "/picture", params={"key": "arxiv:2612.00002", "n": 5}).status_code == 404
    before = len(log)      # each page once
    figures.look_all()
    assert len(log) == before


def test_opened_item_gets_figures_at_once(client, net, web):
    web[0]["https://hamel.dev/1"] = BLOG
    net["hamel"] = [P("Post", "https://hamel.dev/1")]
    fetch.fetch_all()
    assert not client.get(V + "/newsroom").json()["items"][0]["figures_known"]
    t = time.monotonic()
    assert client.post(V + "/figures", params={"key": "url:hamel.dev/1"}, json={}).json()["ok"]
    assert time.monotonic() - t < 0.5
    figures._wanted.submit(lambda: None).result(5)
    end = time.monotonic() + 5
    while not (i := client.get(V + "/newsroom").json()["items"][0])["figures_known"] and time.monotonic() < end:
        pass
    assert len(i["figures"]) == 3


def test_arxiv_requests_wait(monkeypatch):
    """@relation(R-FIG-4, scope=function)"""
    monkeypatch.setattr(web_get, "get", lambda u, **k: b"")
    monkeypatch.setattr(figures, "ARXIV_WAIT", 0.2)
    t = time.monotonic()
    for _ in range(3):
        figures.get("https://arxiv.org/html/1")
    assert time.monotonic() - t >= 0.4
