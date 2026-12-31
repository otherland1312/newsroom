"""AI news for the list of the day: what several outlets report about AI, and what the makers of the models announce themselves.
The headlines are those of the page Hot topics. Plain counting, no model.

@relation(R-CORE-1, R-CORE-12, scope=file)
"""
import datetime as dt
import logging
import re

from .. import db, drift, web_get
from . import feed

log = logging.getLogger("newsroom")
KINDS = ("news",)
SOURCES = [{"id": "ai-news", "name": "AI news", "kind": "news", "tier": 2, "url": "", "site": "", "config": {}}]
MAKERS = (("OpenAI", "https://openai.com/news/rss.xml"), ("Google DeepMind", "https://deepmind.google/blog/rss.xml"),
          ("Anthropic", "https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_news.xml"))      # Anthropic has no feed of its own, this copy is made by others
NAME = r"\b(?:GPT|ChatGPT|Claude|Gemini|Gemma|Grok|Llama|Mistral|DeepSeek|Qwen|Kimi|Hy\d|GLM|MiniMax|Phi|Nemotron|Copilot|Codex|Sora|Veo)(?![a-z])"
ABOUT = re.compile(NAME + r"|\b(?:AI|A\.I\.|OpenAI|Anthropic|DeepMind|xAI|SpaceXSI|LLMs?|chatbots?|language models?)\b")
VERSION = re.compile(NAME + r"[\w .-]{0,18}?\d|\b(?:new|open|frontier|flagship|latest|image|video|coding|reasoning|its)\b[\w ,-]{0,40}\bmodels?\b", re.I)
RELEASE = re.compile(r"\b(?:releas(?:e|es|ed|ing)|launch(?:es|ed|ing)?|introduc(?:es|ed|ing)|unveil(?:s|ed)?|debuts?|rolls? out|announc(?:es|ed|ing)|open[- ]sourc(?:es|ed)|is here|now available)\b", re.I)
SLOW = {"Financial Times", "Bloomberg", "Wall Street Journal", "New York Times", "Economist", "Washington Post", "Techmeme"}      # the text is behind a paywall, or it is only a list of links
DAYS, LEAST = 3, 3      # how old a headline may be, and how many outlets make it news. A new model needs only one


def is_release(title):
    return bool(ABOUT.search(title) and VERSION.search(title) and RELEASE.search(title))


def choose(heads, known=()):
    """heads: as in drift.stories, with maker = True for what a maker says. known: addresses that are items already, so that a story keeps its item while it grows."""
    out, used = [], set()
    single = [{"title": h["title"], "outlets": 1, "headlines": [h], "all": [h]} for h in heads if is_release(h["title"])]
    for s in [*drift.stories(heads), *single]:
        if any(h["url"] in used for h in s["all"]):
            continue
        own = [h for h in s["all"] if h.get("maker") and is_release(h["title"])]
        release = bool(own) or sum(is_release(h["title"]) for h in s["all"]) * 2 >= len(s["all"])
        if sum(bool(ABOUT.search(h["title"])) for h in s["all"]) * 5 < 3 * len(s["all"]) or not release and s["outlets"] < LEAST:
            continue
        used |= {h["url"] for h in s["all"]}
        good = own or sorted((x for x in s["headlines"] if ABOUT.search(x["title"])), key=lambda x: (x["outlet"] in SLOW, release and not is_release(x["title"]), x["grp"] != "ai"))
        h = next((x for x in s["all"] if x["url"] in known), None) or good[0]
        out.append({"title": h["title"], "url": h["url"], "published": max(str(x["published"]) for x in s["all"]), "author": h["outlet"], "body": h["body"],
                    "data": {"votes": s["outlets"], "outlets": s["outlets"], "release": release, "others": [{"outlet": x["outlet"], "title": x["title"], "url": x["url"]} for x in s["headlines"] if x["url"] != h["url"]][:6]}})
    return out


def announced(oldest):
    for name, url in MAKERS:
        try:
            for p in feed.parse(web_get.get(url)):
                if p["published"] >= oldest:
                    yield {"outlet": name, "country": "", "grp": "ai", "title": p["title"], "url": p["url"], "body": p["body"][:600], "published": dt.date.fromisoformat(p["published"]), "maker": True}
        except Exception as ex:      # the outlets are enough
            log.warning("news of %s: %s", name, type(ex).__name__)


def fetch(source, rules):
    oldest = dt.date.today() - dt.timedelta(days=DAYS - 1)
    with db.pool.connection() as c:
        heads = c.execute("select outlet, country, grp, title, url, body, published from headline where published >= %s order by published desc, url", [oldest]).fetchall()
        known = {r["url"] for r in c.execute("select url from place where source_id = %s", [source["id"]])}
    return choose([*announced(oldest.isoformat()), *heads], known)
