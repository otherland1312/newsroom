"""What the model gets to read: the item itself, not only the teaser (R-ASK-3)."""
import hashlib
import json
import re
import urllib.parse

from . import db, figures, settings, web_get
from .text import plain

TEXT_MOST = 1_500_000           # characters, about 400,000 tokens
PDF_MOST = 22_000_000           # bytes. The interface takes 32 MB, and the transport form is a third bigger.
BLOCKS = {"p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "br", "pre", "blockquote", "section", "article", "figcaption", "td"}


class Text(figures.Page):
    """The readable text of a page, with paragraphs."""
    def __init__(self, base):
        super().__init__(base)
        self.out, self.main = [], []

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if tag in BLOCKS:
            self.out.append("\n\n## " if tag in ("h2", "h3", "h4") else "\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag):
        super().handle_endtag(tag)
        if tag in BLOCKS:
            self.out.append("\n")

    @property
    def skip(self):      # a link to another page is part of a sentence here
        return any(x[1] and x[0] != "a" for x in self.open)

    def handle_data(self, data):
        super().handle_data(data)
        if not self.skip and not any(x[0] in ("title", "head") for x in self.open):
            self.out.append(data)
            if any(x[0] in ("article", "main") for x in self.open):
                self.main.append(len(self.out) - 1)

    def text(self):
        parts = self.out
        if sum(len(self.out[n]) for n in self.main) > 600:
            parts = self.out[self.main[0]:self.main[-1] + 1]
        t = re.sub(r"[ \t\r\f\v\u00a0]+", " ", "".join(parts))
        t = re.sub(r"(?m)^ *(- |## )\s+(?=\S)", r"\1", t)      # a paragraph inside of a list line or a heading
        t = re.sub(r"(?m)^ *(-|##) *$", "", t)
        return re.sub(r"\s*\n\s*(\n\s*)*", "\n\n", t).replace("\x00", "").strip()


def pdf_bytes(url):
    """From the picture folder, or loaded again. The folder deletes what was not used for long."""
    f = settings.CACHE / (hashlib.sha256(url.encode()).hexdigest()[:32] + ".pdf")
    if f.exists():
        return f.read_bytes()
    b = figures.get(url, timeout=60, limit=60_000_000)
    settings.CACHE.mkdir(parents=True, exist_ok=True)
    f.write_bytes(b)
    return b


def pdf_text(b):
    import pypdfium2
    from . import pictures
    with pictures._pdf:
        doc = pypdfium2.PdfDocument(b)
        try:
            return "\n\n".join(f"[page {n + 1}]\n" + doc[n].get_textpage().get_text_range() for n in range(len(doc))).replace("\x00", "")
        finally:
            doc.close()


def pdf(url, title):
    b = pdf_bytes(url)
    if not b.startswith(b"%PDF"):
        raise ValueError("this is not a PDF")
    if len(b) <= PDF_MOST:
        return {"kind": "pdf", "title": title, "url": url, "body": "", "note": ""}
    return {"kind": "text", "title": title, "url": url, "body": pdf_text(b), "note": "The PDF is very large. Only its text was read, without the figures."}


def page(url, title, stored):
    """The public page or what the feed delivered, whichever is longer."""
    try:
        b = figures.get(url, timeout=20, limit=25_000_000)
    except (OSError, ValueError):
        b = b""
    if b.startswith(b"%PDF"):
        return pdf(url, title)
    p = Text(url)
    p.feed(b.decode("utf-8", "replace"))
    t = p.text()
    cut = stored.endswith("…") or len(stored) > 19_000        # the feed text is stored up to 20,000 characters
    if len(stored) >= (1.2 if cut else 0.8) * len(t):
        t = stored
    note = "" if len(t) > 1500 else "Only a short part of the text is public."
    return {"kind": "text", "title": title, "url": url, "body": t, "note": note}


def readable(key):
    """The text of an item for the reader, with headings (## ), lists (- ) and paragraphs. None when the stored text is all there is."""
    with db.pool.connection() as c:
        r = c.execute("select body from reading where item_key = %s and position = 0 and kind = 'text' and url <> ''", [key]).fetchone()
        p = c.execute("""select p.title, p.url, s.kind from place p join source s on s.id = p.source_id where p.item_key = %s and s.kind in ('article', 'substack', 'hn') order by (s.kind = 'hn'), s.tier limit 1""", [key]).fetchone()
        body = c.execute("select coalesce(max(body), '') as b from (select body from place where item_key = %s order by length(body) desc limit 1) x", [key]).fetchone()["b"]
    if r and p:
        return r["body"]
    if not p or key.startswith(("arxiv:", "yt:")):
        return None
    f = settings.CACHE / f"text-{hashlib.sha256(key.encode()).hexdigest()[:32]}.txt"
    if f.exists():
        return f.read_text()
    d = page(p["url"], p["title"], "")
    t = d["body"] if d["kind"] == "text" else ""
    if len(t) < max(300, 0.6 * len(body)):      # the page shows less than the feed sent
        return None
    settings.CACHE.mkdir(parents=True, exist_ok=True)
    f.write_text(t)
    return t


def discussion(url):
    """The comments on Hacker News, in the order of the page, best threads first."""
    n = re.search(r"id=(\d+)", url)[1]
    d = json.loads(web_get.get(f"https://hn.algolia.com/api/v1/items/{n}", timeout=20, tries=1))
    out, count, total = [], 0, 0

    def walk(c, depth):
        nonlocal count, total
        for x in c.get("children") or []:
            if x.get("text"):
                total += 1
                if sum(map(len, out)) < 150_000:
                    count += 1
                    out.append(f"{'  ' * depth}{x.get('author')}: {plain(x['text'])}")
            walk(x, depth + 1)
    walk(d, 0)
    if not out:
        return None
    return {"kind": "text", "title": "Discussion on Hacker News", "url": url, "body": "\n\n".join(out), "note": "" if count == total else f"The first {count} of {total} comments were read."}


def collect(item):
    """item: key, kind, title, url, body, discussion. Returns the documents."""
    key, kind, title, url = item["key"], item["kind"], item["title"], item["url"]
    if key.startswith("arxiv:"):
        docs = [pdf("https://arxiv.org/pdf/" + key[6:], title)]
    elif kind == "video":
        docs = [{"kind": "text", "title": title, "url": url, "body": item["body"], "note": "Only the description of the video was read, not what is said in it."}]
    elif kind == "model":
        t = figures.get(url.rstrip("/") + "/raw/main/README.md", timeout=20).decode("utf-8", "replace").replace("\x00", "")
        docs = [{"kind": "text", "title": "Model card of " + title, "url": url, "body": t, "note": ""}]
    elif not url:
        docs = [{"kind": "text", "title": title, "url": "", "body": item["body"], "note": ""}]
    else:
        docs = [page(url, title, item["body"])]
    if item["discussion"]:
        try:
            if d := discussion(item["discussion"]):
                docs.append(d)
        except (OSError, ValueError, KeyError):
            pass
    for d in docs:
        if len(d["body"]) > TEXT_MOST:
            d["body"], d["note"] = d["body"][:TEXT_MOST], (d["note"] + " The text is very long. Only its first part was read.").strip()
    docs = [d for n, d in enumerate(docs) if n or d["kind"] == "pdf" or len(d["body"].strip()) > 80]      # a discussion may be short
    if not docs:
        raise ValueError("no readable text was found for this item")
    return docs
