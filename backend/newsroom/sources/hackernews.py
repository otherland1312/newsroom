"""Hacker News: stories with their points and their discussion.

@relation(R-CORE-1, R-CORE-8, scope=file)
"""
import json
import re
import time

from .. import web_get
from .news import NAME

KINDS = ("hn",)


def fetch(source, rules):
    f = source["config"]["filter"]
    url = source["url"].replace("{since_unix}", str(int(time.time()) - 7 * 86400))
    topic, avoid = re.compile("|".join([f["narrow_regex"], NAME + r"[ -]?[\w.]*\d",      # a new model by its name, such as Grok 5
                                         *(rules["topics"][t] for t in rules.get("own", ()))]), re.I), re.compile(f["exclude_url_regex"], re.I)
    out = []
    for x in json.loads(web_get.get(url))["hits"]:
        u, points = x.get("url") or "", x.get("points") or 0
        if not u.startswith("http"):
            continue
        out.append({"title": x["title"], "url": u, "published": x["created_at"][:10],
                    "weak": bool(avoid.search(u)) or points < f["narrow_min_points"] or not topic.search(x["title"]),
                    "data": {"votes": points, "comments": x.get("num_comments") or 0,
                             "discussion": "https://news.ycombinator.com/item?id=" + x["objectID"]}})
    return out
