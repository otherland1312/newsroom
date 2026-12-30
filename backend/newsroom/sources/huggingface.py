"""Hugging Face: Daily Papers with the trending list, and trending models.

@relation(R-CORE-1, scope=file)
"""
import datetime as dt
import json
import re
from concurrent.futures import ThreadPoolExecutor

from .. import web_get
from ..text import day, plain
from .arxiv import people

KINDS = ("hf", "model")
API = "https://huggingface.co/api/"


def fetch(source, rules):
    return models(rules) if source["kind"] == "model" else papers(rules)


def papers(rules):
    today = dt.date.today()
    urls = [f"{API}daily_papers?date={today - dt.timedelta(days=d)}&limit=100" for d in range(rules["hf_days"])]
    urls.append(API + "daily_papers?sort=trending&limit=50")

    def one(u):
        try:
            return json.loads(web_get.get(u))
        except Exception as ex:
            return ex
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(one, urls))
    if all(isinstance(a, Exception) for a in answers):
        raise answers[0]
    out = {}
    for u, a in zip(urls, answers):
        for it in a if isinstance(a, list) else []:
            p = it.get("paper") or {}
            if not re.fullmatch(r"\d{4}\.\d{4,5}", p.get("id") or ""):
                continue
            q = out.setdefault(p["id"], {
                "title": " ".join((p.get("title") or "").split()), "url": "https://huggingface.co/papers/" + p["id"],
                "published": day(p.get("publishedAt")) or today.isoformat(), "body": " ".join((p.get("summary") or "").split()),
                "author": people([x.get("name", "") for x in p.get("authors") or []]),
                "data": {"votes": 0, "trending": False, "code": p.get("githubRepo")}})
            q["data"]["votes"] = max(q["data"]["votes"], p.get("upvotes") or 0)
            q["data"]["trending"] |= "trending" in u
    return list(out.values())


def models(rules):
    bad, out = re.compile(rules["model_exclude"], re.I), []
    for rank, m in enumerate(json.loads(web_get.get(API + "models?sort=trendingScore&direction=-1&limit=100&full=true")), 1):
        mid, tags = m.get("id") or "", m.get("tags") or []
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", mid) or bad.search(mid + " " + " ".join(tags)) or not day(m.get("createdAt")):
            continue
        out.append({"title": mid.split("/")[1], "author": mid.split("/")[0], "url": "https://huggingface.co/" + mid,
                    "published": day(m["createdAt"]), "body": "",
                    "data": {"votes": m.get("likes", 0), "downloads": m.get("downloads", 0), "rank": rank, "task": m.get("pipeline_tag") or "",
                             "licence": next((t[8:] for t in tags if t.startswith("license:")), "")}})
    out = out[:40]
    with ThreadPoolExecutor(6) as pool:
        for p, body in zip(out, pool.map(lambda p: card(p["url"]), out)):
            p["body"] = body
    return out


def card(url):
    """First lines of the model card, so the reader learns what the model is."""
    try:
        t = web_get.get(url + "/raw/main/README.md", timeout=10, tries=1).decode("utf-8", "replace")
    except Exception:
        return ""
    t = re.sub(r"(?s)\A\s*---\n.*?\n---\n", "", t)
    t = re.sub(r"(?s)```.*?```|<!--.*?-->|!\[[^\]]*\]\([^)]*\)", " ", t)
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"\*\*|__|`", "", re.sub(r"(?m)^\s*>\s?(\[!\w+\])?", "", t))
    parts = [plain(x, 700) for x in re.split(r"\n\s*\n", t) if not re.match(r"\s*(#|\||[-*] )", x)]
    return plain(" ".join(x for x in parts if len(x.split()) > 12), 1500)
