"""RSS and Atom: blogs, Substacks and YouTube channels.

@relation(R-CORE-1, R-QUA-3, scope=file)
"""
import html
import re
import urllib.parse
import xml.etree.ElementTree as ET

from .. import web_get
from ..text import day, plain

KINDS = ("article", "substack", "video")
MEDIA = "{http://search.yahoo.com/mrss/}"


def parse(raw):
    if b"<!ENTITY" in raw[:20000]:
        raise ValueError("feed declares entities")
    out = []
    for e in ET.fromstring(raw.lstrip()).iter():
        if not isinstance(e.tag, str) or e.tag.rsplit("}", 1)[-1] not in ("entry", "item"):
            continue

        def t(*names):
            for n in names:
                x = e.find("{*}" + n)
                s = "".join(x.itertext()).strip() if x is not None else ""
                if s:
                    return s
            return ""
        links = [ln.get("href") or (ln.text or "").strip() for ln in e.findall("{*}link") if ln.get("rel", "alternate") == "alternate"]
        link = next((u for u in links if u.startswith(("http://", "https://"))), None)
        title, published = plain(t("title"), 300), day(t("published", "pubDate", "date", "updated"))
        if not link or not title or not published:
            continue
        body = t("encoded", "content", "description", "summary")
        img = next((x.get("url") for x in e.findall("{*}enclosure") if x.get("type", "").startswith("image/")), None)
        thumb, desc = e.find(f".//{MEDIA}thumbnail"), e.find(f".//{MEDIA}description")
        if not img and thumb is not None:
            img = thumb.get("url")
        if not img and (m := re.search(r"""<img\b[^>]*?\ssrc=["']([^"']+)""", body)):
            img = html.unescape(m[1])
        img = urllib.parse.urljoin(link, img) if img else None
        if desc is not None and desc.text:
            body = desc.text
        words = len(plain(body, 10**7).split())
        if words < 60:
            body = t("description", "summary") or body
        a = e.find("{*}author/{*}name")
        out.append({"title": title, "url": link, "published": published, "body": plain(body),
                    "author": (a.text or "").strip() if a is not None else plain(t("creator"), 100),
                    "image_url": img if img and img.startswith(("http://", "https://")) else None,
                    "data": {"words": words} if words >= 300 else {}})
    return out


def fetch(source, rules):
    out = parse(web_get.get(source["url"]))
    if not out:
        raise ValueError("no items in the feed")
    return out
