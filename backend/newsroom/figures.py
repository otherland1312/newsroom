"""Find the figures of an item at its source, with captions (R-FIG). The most telling one comes first.

@relation(R-FIG-1, R-FIG-2, R-FIG-4, scope=file)
"""
import datetime as dt
import logging
import re
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

from . import pictures, settings, web_get
from .db import pool

log = logging.getLogger("newsroom")
MOST = 8                 # figures per item
LIKELY = 60              # items with the best scores that get figures, besides the picks and the starred ones
TRIES = 3                # on different days. The web page of a paper often comes a day later.
ARXIV_WAIT = 15.0        # what arxiv.org/robots.txt asks for
NO_FIGURE = re.compile(r"logo|icon|badge|avatar|emoji|sprite|spacer|pixel|shields\.io|gravatar|profile|headshot|favicon|button|follow-us|opengraph|og-image|social|share|banner-ad|\.svg(\?|$)|^data:", re.I)
TELLING = re.compile(r"overview|pipeline|architecture|framework|teaser|workflow|illustrat|our (method|approach|system)|we (propose|introduce|present)", re.I)
PICTURE = re.compile(r"\.(png|jpe?g|webp|gif|svg)\b|/image/|^#", re.I)
EMPTY_CAPTION = re.compile(r"^(\[?uncaptioned image\]?|(click|tap)\b.{0,30}|refer to caption|image|figure|enlarge)[.:]?$", re.I)
OTHERS = re.compile(r"related|recommend|featured|sidebar|\bcards?\b|footer|newsletter-|subscribe|comments?\b|byline|pencraft pc-display-flex pc-gap", re.I)   # parts of a page about something else
VOID = {"img", "br", "hr", "meta", "link", "input", "source", "wbr", "col", "area", "base", "embed", "track"}
_arxiv, _last, _busy = threading.Lock(), [0.0], threading.Lock()


def get(url, **k):
    """Requests to arXiv go one after the other, with a pause."""
    if not (urllib.parse.urlsplit(url).hostname or "").endswith("arxiv.org"):
        return web_get.get(url, tries=1, **k)
    with _arxiv:
        time.sleep(0 if settings.OFFLINE else max(0, _last[0] + ARXIV_WAIT - time.monotonic()))
        try:
            return web_get.get(url, tries=1, **k)
        finally:
            _last[0] = time.monotonic()


class Page(HTMLParser):
    """Collects pictures outside of navigation. All panels of one figure share its caption."""
    SKIP = {"nav", "header", "footer", "aside", "form"}
    TEXT = {"script", "style", "noscript", "annotation", "annotation-xml"}     # never content, also inside a figure

    def __init__(self, base):
        super().__init__()
        self.base, self.found, self.stack, self.open, self.cap, self.card = base, [], [], [], None, None

    @property
    def skip(self):
        return any(x[1] for x in self.open)

    def handle_starttag(self, tag, attrs):
        a = {k: v or "" for k, v in attrs}
        if tag == "base" and a.get("href"):
            self.base = urllib.parse.urljoin(self.base, a["href"])
        if tag == "meta" and a.get("property", a.get("name")) in ("og:image", "twitter:image") and not self.card:
            self.card = a.get("content")
        if tag not in VOID:
            in_figure = bool(self.stack)
            # a picture that leads to another page is a preview of that page or a logo
            away = tag == "a" and a.get("href") and not PICTURE.search(a["href"])
            other = tag not in ("html", "body", "main", "article") and OTHERS.search(a.get("class", "") + " " + a.get("id", ""))
            self.open.append((tag, tag in self.TEXT or (not in_figure and bool(tag in self.SKIP or away or other))))
        if tag == "figure":
            self.stack.append({"from": len(self.found), "caption": ""})
        if tag == "figcaption" and self.stack:
            self.cap = []
        if tag == "img" and not self.skip:
            src = a.get("src", "")
            if not src or src.startswith("data:"):
                src = a.get("data-src") or (a.get("srcset") or a.get("data-srcset") or "").split(",")[-1].strip().split(" ")[0]
            size = [int(m[0]) if (m := re.match(r"\d+", a.get(k, ""))) else None for k in ("width", "height")]
            if src and not NO_FIGURE.search(src) and not NO_FIGURE.search(a.get("class", "")) and not any(x and x < 90 for x in size):
                alt = " ".join(a.get("alt", "").split())
                self.found.append({"url": urllib.parse.urljoin(self.base, src.strip()), "caption": alt if len(alt) > 15 and not re.match("refer to caption|https?:", alt, re.I) else "", "group": None})

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for n in range(len(self.open) - 1, -1, -1):      # pages forget to close things
            if self.open[n][0] == tag:
                del self.open[n:]
                break
        if tag == "figcaption" and self.cap is not None and self.stack:
            self.stack[-1]["caption"], self.cap = " ".join("".join(self.cap).split()), None
        if tag == "figure" and self.stack:
            f = self.stack.pop()
            for x in self.found[f["from"]:]:
                x["caption"], x["group"] = f["caption"] or x["caption"], (len(self.stack), f["from"])

    def handle_data(self, data):
        if self.cap is not None and not self.skip:
            self.cap.append(data)


def from_html(b, url):
    p = Page(url)
    p.feed(b.decode("utf-8", "replace"))
    out, groups, seen = [], {}, set()
    for f in p.found:
        groups[f["group"]] = groups.get(f["group"], 0) + 1
        if f["url"] not in seen and (f["group"] is None or groups[f["group"]] <= 2):
            seen.add(f["url"])
            out.append((f["url"], "" if EMPTY_CAPTION.search(f["caption"]) else f["caption"][:600]))
    if p.card and not NO_FIGURE.search(p.card):
        card = urllib.parse.urljoin(url, p.card)
        if card not in seen:
            out.append((card, ""))
    return out


def from_markdown(text, url):
    text = re.sub(r"(?s)```.*?```", "", text)
    out = []
    for m in re.finditer(r"!\[([^\]]*)\]\(\s*<?([^)\s>]+)[^)]*\)|<img\b[^>]*?\bsrc=[\"']([^\"']+)[\"'][^>]*>", text):
        src = m[2] or m[3]
        if not NO_FIGURE.search(src):
            out.append((urllib.parse.urljoin(url, src), (m[1] or "") if len(m[1] or "") > 15 else ""))
    return list(dict(out).items())


def from_pdf(b, url):
    """Find 'Figure 1:' on the first pages and take the drawing above it."""
    import pypdfium2
    out = []
    with pictures._pdf:
        doc = pypdfium2.PdfDocument(b)
        try:
            for n in range(min(len(doc), 12)):
                page = doc[n]
                w, h = page.get_size()
                text = page.get_textpage()
                s = text.get_text_range()
                heads = [(m, text.get_charbox(m.start())) for m in re.finditer(r"(?m)^(Figure|Fig\.) ?\d+ ?[:.|]", s)]
                shapes = [o.get_bounds() for o in page.get_objects(max_depth=1) if o.type in (2, 3, 5)]
                shapes = [x for x in shapes if x[2] - x[0] > 3 and x[3] - x[1] > 3 and (x[2] - x[0]) * (x[3] - x[1]) < 0.8 * w * h]
                for m, (cx, _, _, top) in heads:
                    limit = min([b0 for _, (x0, b0, _, _) in heads if b0 > top + 5 and abs(x0 - cx) < w * 0.3] or [h])
                    box = None
                    for x in sorted((x for x in shapes if x[1] >= top - 4 and x[3] <= limit + 4), key=lambda x: x[1]):
                        if box is None and (x[1] - top > 60 or x[2] < cx - 20):
                            continue
                        if box and x[1] - box[3] > 40:
                            break
                        box = list(x) if box is None else [min(box[0], x[0]), min(box[1], x[1]), max(box[2], x[2]), max(box[3], x[3])]
                    if box and box[2] - box[0] > 120 and box[3] - box[1] > 50:
                        cap = " ".join(s[m.start():m.start() + 500].split())
                        cap = re.split(r"(?<=[.])\s(?=[A-Z])", cap)
                        box = [max(0, box[0] - 6), max(0, max(top + 1, box[1] - 6)), min(w, box[2] + 6), min(h, box[3] + 6)]
                        out.append((f"pdf:{url}#{n}," + ",".join(f"{x:.0f}" for x in box), " ".join(cap[:3])[:400]))
        finally:
            doc.close()
    return out


def candidates(item):
    """All possible figures of an item, best first."""
    key, kind, url, own = item["key"], item["kind"], item["url"], item["image_url"]
    if key.startswith("arxiv:"):
        try:
            found = from_html(get("https://arxiv.org/html/" + key[6:], timeout=25), "https://arxiv.org/html/" + key[6:])
        except OSError:
            found = []
        if not any(good(u) for u, _ in found[:2]):
            pdf = "https://arxiv.org/pdf/" + key[6:]
            found = from_pdf(get(pdf, timeout=40, limit=40_000_000), pdf)
        best = next((n for n, f in enumerate(found[:5]) if TELLING.search(f[1][:300])), 0)
        return found[best:best + 1] + found[:best] + found[best + 1:]
    if kind == "video":
        return [(own, "")] if own else []
    if kind == "model":
        base = url.rstrip("/") + "/resolve/main/"
        return from_markdown(get(base + "README.md", timeout=15).decode("utf-8", "replace"), base)
    found = from_html(get(url, timeout=15, limit=6_000_000), url) if url else []
    if own and not NO_FIGURE.search(own):
        same = [f for f in found if key_of(f[0]) == key_of(own)]
        found = (same or [(own, "")]) + [f for f in found if f not in same]
    return found


def key_of(u):
    """The same picture in different sizes has the same file name."""
    return urllib.parse.unquote(u).split("?")[0].rsplit("/", 1)[-1].lower()


def good(url):
    if "arxiv.org" in url:
        with _arxiv:
            time.sleep(max(0, _last[0] + 1 - time.monotonic()))
            p = pictures.picture(url)
            _last[0] = time.monotonic()
    else:
        p = pictures.picture(url)
    return p[1:] if p and p[1] >= 320 and p[2] >= 130 and 0.3 <= p[1] / p[2] <= 7 else None


def look(item):
    """Find and store the figures of one item. The first two are loaded and checked, so that a tile never shows a broken one."""
    found, error, out = [], None, []
    try:
        found = candidates(item)
    except Exception as ex:
        error = f"{type(ex).__name__}: {ex}"[:120]
        if item["image_url"]:
            found = [(item["image_url"], "")]
    seen, checked = set(), 0
    for url, caption in found[:20]:
        if len(out) >= MOST:
            break
        if key_of(url) in seen and not url.startswith("pdf:"):
            continue
        seen.add(key_of(url))
        size = None
        if checked < 2 or "arxiv.org" not in url:
            size = good(url)
            if not size:
                continue
            checked += 1
        out.append((url, caption, *(size or (None, None))))
    with pool.connection() as c:
        if not c.execute("select 1 from item where key = %s for update", [item["key"]]).fetchone():
            return out
        c.execute("delete from figure where item_key = %s", [item["key"]])
        for n, (url, caption, w, h) in enumerate(out):
            c.execute("insert into figure (item_key, position, url, caption, width, height) values (%s,%s,%s,%s,%s,%s)", [item["key"], n, url, caption, w, h])
        c.execute("update item set figures_at = now(), figures_tries = figures_tries + 1 where key = %s", [item["key"]])
    if error:
        log.info("figures %s: %s", item["key"], error)
    return out


def due(keys):
    """What a search needs to know about these items, in the same order. Only those that are not done yet."""
    with pool.connection() as c:
        rows = {r["key"]: r for r in c.execute("""
            select distinct on (i.key) i.key, s.kind, p.url, (select image_url from place q where q.item_key = i.key and image_url is not null limit 1) as image_url
            from item i join place p on p.item_key = i.key join source s on s.id = p.source_id
            where i.key = any(%s) and (i.figures_at is null or (i.figures_tries < %s and i.figures_at < now() - interval '20 hours'
                and not exists (select 1 from figure f where f.item_key = i.key)))
            order by i.key, (s.kind = 'hn'), s.tier""", [list(keys), TRIES])}
    return [rows[k] for k in keys if k in rows]


def look_all():
    """Today's list first, then what the reader marked, then the best of the rest. False if another search is running."""
    from .today import edition
    if not _busy.acquire(blocking=False):
        return False
    try:
        _, today, built, _, state, _ = edition()
        kept = [k for k, v in state.items() if v["star"] or v["queued"]]
        likely = [i["key"] for i in built if not i["blocked"] and i["age"] <= 14]
        extra = [k for kind in dict.fromkeys(i["kind"] for i in built) for k in [i["key"] for i in built if i["kind"] == kind and not i["blocked"]][:12]]
        for group in (today, list(dict.fromkeys(kept + extra + likely[:LIKELY]))):
            items = due(group)
            with ThreadPoolExecutor(6) as threads:     # arXiv waits in its own line, the others do not wait for it
                list(threads.map(look, [i for i in items if not i["key"].startswith("arxiv:")] if group is not today else items))
            if group is not today:
                for n, i in enumerate([i for i in items if i["key"].startswith("arxiv:")], 1):
                    look(i)
                    if n % 10 == 0:
                        tell_pages()
            if items:
                tell_pages()
        return True
    finally:
        _busy.release()


_wanted = ThreadPoolExecutor(2, thread_name_prefix="figures")
_asked = set()


def want(key):
    """The reader opened this item. Search in the background and tell the pages, because arXiv can take a while."""
    if key in _asked:
        return
    _asked.add(key)

    def work():
        try:
            for i in due([key]):
                look(i)
            tell_pages()
        except Exception:
            log.exception("figures")
        finally:
            _asked.discard(key)
    _wanted.submit(work)


def tell_pages():
    with pool.connection() as c:
        c.execute("""select pg_notify('newsroom', '{"table": "items"}')""")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    pool.open()
    t = dt.datetime.now()
    look_all()
    with pool.connection() as c:
        for r in c.execute("""select s.kind, count(distinct i.key) as looked, count(distinct f.item_key) as with_figure, count(distinct (f.item_key, f.position)) as figures
                from item i join place p on p.item_key = i.key join source s on s.id = p.source_id left join figure f on f.item_key = i.key where i.figures_at is not null group by 1 order by 1"""):
            print(f"{r['kind']:10} {r['with_figure']:3} of {r['looked']:3} items have figures, {r['figures']} figures")
    print(dt.datetime.now() - t)
    pool.close()
