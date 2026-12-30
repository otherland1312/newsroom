"""Search by topic instead of by day (R-ROOM-2): paper databases, Hacker News, Wikipedia. Everything here is free and needs no login.

@relation(R-ROOM-2, scope=file)
"""
import html
import json
import logging
import math
import re
import time
import urllib.error
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

from . import reading, web_get
from .sources import arxiv
from .text import day, item_key, plain

log = logging.getLogger("newsroom.rooms")
VIDEO = re.compile(r"youtube\.com/watch|youtu\.be/|vimeo\.com/\d|gdcvault\.com/play", re.I)
POOR = re.compile(r"^https?://([\w-]+\.)*(facebook|instagram|tiktok|pinterest|quora|linkedin|x|twitter|researchgate|scribd|academia)\.(com|net|edu)(/|$)", re.I)


def _json(url, timeout=25):
    return json.loads(web_get.get(url, timeout=timeout, tries=2))


def _q(text):
    return urllib.parse.quote(re.sub(r"[^\w\s.+#-]", " ", text).strip())


def openalex(text):
    base = "https://api.openalex.org/works?select=title,publication_date,cited_by_count,doi,open_access,authorships,abstract_inverted_index,locations,type&"
    out = []
    for part in (f"filter=title_and_abstract.search:{_q(text)}&per-page=25", f"filter=title.search:{_q(text)}&sort=cited_by_count:desc&per-page=10"):
        for w in _json(base + part)["results"]:
            if not w.get("title") or w["type"] in ("paratext", "dataset", "software", "erratum", "peer-review"):
                continue
            pages = [x.get("landing_page_url") or "" for x in w.get("locations") or []]
            url = next((u for u in pages if "arxiv.org/abs" in u), None) or (w.get("open_access") or {}).get("oa_url") or w.get("doi") or next(filter(None, pages), "")
            words = sorted((n, t) for t, places in (w.get("abstract_inverted_index") or {}).items() for n in places)
            out.append({"title": plain(w["title"], 300), "url": url, "published": w.get("publication_date"), "body": plain(" ".join(t for _, t in words)),
                        "author": arxiv.people([a["author"]["display_name"] for a in w.get("authorships") or [] if a.get("author")]), "kind": "paper",
                        "facts": {"citations": w.get("cited_by_count") or 0, **({} if (w.get("open_access") or {}).get("oa_url") else {"closed": True})}})
    return out


def huggingface(text):
    return [{"title": p["title"], "url": "https://arxiv.org/abs/" + p["id"], "published": day(p.get("publishedAt")), "body": plain(p.get("summary") or ""),
             "author": arxiv.people([a.get("name", "") for a in p.get("authors") or []]), "kind": "paper", "facts": {"upvotes": p.get("upvotes") or 0}}
            for p in (x["paper"] for x in _json("https://huggingface.co/api/papers/search?q=" + _q(text))[:25])]


def arxiv_papers(text):
    words = [w for w in re.findall(r"[\w-]+", text) if len(w) > 2][:5]
    return [{**p, "kind": "paper", "facts": {}} for p in arxiv.ask(" AND ".join(f"abs:{w}" for w in words), 25, "relevance")] if words else []


def hackernews(text):
    d = _json(f"https://hn.algolia.com/api/v1/search?query={_q(text)}&tags=story&hitsPerPage=30&numericFilters=points%3E20&restrictSearchableAttributes=title,url")
    return [{"title": x["title"], "url": x["url"], "published": x["created_at"][:10], "body": "", "author": "", "kind": "article",
             "facts": {"hn": x["points"]}, "discussion": {"discussion": "https://news.ycombinator.com/item?id=" + x["objectID"], "comments": x.get("num_comments") or 0}}
            for x in d["hits"] if (x.get("url") or "").startswith("http")]


def wikipedia(text):
    d = _json(f"https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch={_q(text)}&gsrlimit=1&prop=extracts|info&exintro=1&explaintext=1&inprop=url&format=json")
    return [{"title": p["title"] + " (Wikipedia)", "url": p["fullurl"], "published": None, "body": p.get("extract") or "", "author": "", "kind": "article", "facts": {}}
            for p in d.get("query", {}).get("pages", {}).values()]


PLACES = {"OpenAlex": openalex, "Hugging Face": huggingface, "arXiv": arxiv_papers, "Hacker News": hackernews, "Wikipedia": wikipedia}


def look_at(p):
    """Open a page: is it there, what is its title, date and text? None: it does not exist."""
    try:
        b = web_get.get(p["url"], timeout=15, tries=1, limit=25_000_000)
    except urllib.error.HTTPError as ex:
        return {**p, "facts": {**p["facts"], "unchecked": True}} if ex.code in (401, 403, 405, 429) and p.get("found") else None      # the site refuses programs. The search has seen it.
    except (OSError, ValueError):
        return None
    if b.startswith(b"%PDF"):
        return p
    t = b.decode("utf-8", "replace")

    def meta(*names):
        for n in names:
            m = re.search(rf"""<meta\b(?=[^>]*(?:property|name|itemprop)=["']{n}["'])[^>]*content=(["'])(.*?)\1""", t, re.S | re.I)
            if m and m[2].strip():
                return html.unescape(m[2]).strip()
    page = reading.Text(p["url"])
    page.feed(t)
    text = page.text()
    date = meta("article:published_time", "datePublished", "date", "citation_publication_date") or next(iter(re.findall(r'"datePublished"\s*:\s*"([^"]{8,40})"', t)), "")
    picture = meta("og:image", "twitter:image")
    head = re.search(r"<title[^>]*>(.*?)</title>", t, re.S | re.I)
    return {**p, "title": p["title"] or plain(meta("og:title") or (head[1] if head else ""), 300) or p["url"], "published": p.get("published") or day(date.replace("/", "-")),
            "body": p["body"] or plain(html.escape(text, quote=False)), "teaser": meta("og:description", "description") or "", "words": len(text.split()),
            "image_url": urllib.parse.urljoin(p["url"], picture) if picture else None, "author": p["author"] or plain(meta("author") or "", 80)}


def gather(searches, found, step=lambda t: None):
    """searches: short texts. found: addresses from the web search of the model, [{title, url, why}]. Returns {key: candidate}, best first, and the places that failed."""
    step("Searching papers and discussions")
    failed, lists = set(), []

    def ask(place, texts):      # each place gets one question at a time
        for n, s in enumerate(texts):
            try:
                if n and place == "arXiv":
                    time.sleep(3)      # the pause that arXiv asks for
                lists.append((place, PLACES[place](s)))
            except Exception as ex:
                log.warning("%s: %s: %s", place, type(ex).__name__, str(ex)[:200])
                failed.add(place)
    with ThreadPoolExecutor(5) as threads:
        list(threads.map(lambda p: ask(p, searches[:1] if p == "Wikipedia" else searches[:5]), PLACES))
    web = [{"title": plain(str(f.get("title") or ""), 300), "url": str(f["url"]), "published": None, "body": "", "author": "", "kind": "article", "facts": {}, "found": True, "note": plain(str(f.get("why") or ""), 400)}
           for f in found if isinstance(f, dict) and str(f.get("url") or "").startswith("http")][:30]
    out, rank = {}, {}
    for place, l in [("web", web), *lists]:
        for n, p in enumerate(l):
            if not p["url"].startswith("http") or POOR.search(p["url"]):
                continue
            key = item_key(p["url"])
            if key not in out:
                same = next((k for k, q in out.items() if _name(q["title"]) == _name(p["title"]) and len(_name(p["title"])) > 20), None)      # one paper at two addresses
                key = same or key
            rank[key] = rank.get(key, 0) + 1 / (n + 4) + (.5 if place == "web" else 0)
            if key in out:
                q = out[key]
                q["facts"] = {**q["facts"], **{k: max(v, q["facts"].get(k, 0)) for k, v in p["facts"].items()}}
                for k in ("body", "author", "published", "discussion"):
                    q[k] = q.get(k) or p.get(k)
            else:
                out[key] = {**p, "facts": dict(p["facts"])}
            if key.startswith("arxiv:"):
                out[key].update(kind="arxiv", url="https://arxiv.org/abs/" + key[6:])
            elif VIDEO.search(p["url"]):
                out[key]["kind"] = "video"
    for k, p in out.items():
        f = p["facts"]
        rank[k] += .06 * math.log10(1 + f.get("citations", 0)) + .06 * math.log10(1 + f.get("hn", 0)) + .05 * math.log10(1 + f.get("upvotes", 0))
    order = sorted(out, key=rank.get, reverse=True)
    papers = [k for k in order if out[k]["kind"] in ("paper", "arxiv")][:65]
    others = [k for k in order if out[k]["kind"] not in ("paper", "arxiv")][:55]
    look = [k for k in others if not out[k]["body"]]
    step(f"Opening {len(look)} pages")
    with ThreadPoolExecutor(12) as threads:
        for k, p in zip(look, threads.map(look_at, [out[k] for k in look]), strict=True):
            if p:
                out[k] = p
            else:
                others.remove(k)
    keep = set(papers) | set(others)
    return {k: out[k] for k in order if k in keep}, sorted(failed)


def _name(t):
    return re.sub(r"\W+", "", t.lower())
