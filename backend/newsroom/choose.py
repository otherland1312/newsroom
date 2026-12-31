"""Points and picks. Pure functions: rows in, plain data out. Reasons are codes, each view finds its own words.

@relation(R-CORE-2, R-CORE-3, R-CORE-4, R-ARC-4, R-INT-3, scope=file)
"""
import re

ORDER = ["article", "substack", "newsletter", "news", "video", "hf", "arxiv", "model", "hn"]   # which place names a merged item
OPEN_KINDS = {"hf", "arxiv", "model", "hn", "news"}                                       # sources that anybody can enter
AGE = 14                                                                               # days, for a kind that rules.json does not name


def rank(kind):
    return ORDER.index(kind) if kind in ORDER else len(ORDER)


def reason(code, points, **data):
    return {"code": code, "points": points, **data}


def build(items, state, rules, sources, today):
    """items: {key: {first_seen, places: {source_id: place}}}. Returns items with points, best first."""
    topics = {t: re.compile(r, re.I) for t, r in rules["topics"].items()}
    avoid, bait = re.compile(rules["avoid"], re.I), re.compile(rules["clickbait"])
    out, taste, twice = [], {}, set()
    for key, it in items.items():
        places = sorted(((s, p) for s, p in it["places"].items() if s in sources),
                        key=lambda x: (rank(sources[x[0]]["kind"]), sources[x[0]]["tier"], x[0]))
        if not places:
            continue
        sid, p = places[0]
        src, kind = sources[sid], sources[sid]["kind"]
        if kind != "hn" and (sid, p["title"].lower()) in twice:   # some newsletters publish one post under two addresses
            continue
        twice.add((sid, p["title"].lower()))
        body = next((q["body"] for _, q in places if q["body"]), "")
        in_title = [t for t, r in topics.items() if r.search(p["title"])]
        in_text = [t for t, r in topics.items() if t not in in_title and len(r.findall(body)) >= 2]
        if (kind in ("hf", "arxiv") or src["config"].get("needs_topic")) and not in_title and not in_text:
            continue
        age, tier, d = (today - p["published"]).days, min(sources[s]["tier"] for s, _ in places), p["data"]
        why = [reason("source", 4 - tier, name=src["name"], tier=tier, open=kind in OPEN_KINDS)]
        if kind == "model":
            why += [reason("model_kind", 2 if d["task"] in rules["model_tasks"] else 0, language=d["task"] in rules["model_tasks"]),
                    reason("trending_rank", 2 if d["rank"] <= 15 else 1, rank=d["rank"]),
                    reason("likes", 1 if d["votes"] >= 500 else 0, likes=d["votes"])]
        else:
            why.append(reason("topics", min(4, 2 * len(in_title) + bool(in_text) + any(t in rules.get("strong", ()) for t in in_title)), title=in_title, text=in_text))
            if kind == "news":
                n = d.get("outlets", 1)
                why.append(reason("outlets", 4 if n >= 8 else 3 if n >= 5 else 2 if n >= 3 else 1, outlets=n))
                why.append(reason("release", 3 if d.get("release") else 0))
            hn = max((q["data"].get("votes", 0) for s, q in places if sources[s]["kind"] == "hn"), default=0)
            hf = next((q["data"] for s, q in places if sources[s]["kind"] == "hf"), None)
            if hn or hf:
                votes = hf["votes"] if hf else 0
                why.append(reason("readers", 2 if hn >= 400 or votes >= 50 else 1 if hn >= 150 or votes >= 15 else 0,
                                  hn=hn or None, hf=votes if hf else None, trending=bool(hf and hf["trending"])))
        why.append(reason("age", 1 if age <= 4 else 0 if age <= 7 else -1, days=age))
        blocked = False
        unwanted = kind in ("hf", "arxiv", "hn") and not any(t in rules.get("strong", ()) for t in in_title) and next(      # a strong interest in the title counts more
            (m[0] for m in avoid.finditer(p["title"]) if not any(topics[t].search(m[0]) for t in rules.get("own", ()))), None)
        if unwanted:
            why.append(reason("applied_field", -3, word=unwanted))
            blocked = True
        if kind != "model" and bait.search(p["title"]):
            why.append(reason("clickbait", -3))
            blocked = True
        me = state.get(key, {})
        tags = ([] if kind in OPEN_KINDS else [sid]) + in_title
        for t in tags:
            taste[t] = taste.get(t, 0) + bool(me.get("more")) - bool(me.get("hidden"))
        talk = max((q["data"] for _, q in places if q["data"].get("discussion")), key=lambda q: q["comments"], default=None)
        votes = -d["rank"] if kind == "model" else max(q["data"].get("votes", 0) for _, q in places)
        paper = key[6:] if key.startswith("arxiv:") else None
        links = [{"name": sources[s]["name"], "url": q["data"].get("discussion") or q["url"]} for s, q in places if q["url"]]
        links += [{"name": x["outlet"], "url": x["url"]} for x in d.get("others", [])]
        if paper and not any("arxiv.org" in ln["url"] for ln in links):
            links.append({"name": "arXiv", "url": f"https://arxiv.org/abs/{paper}"})
        if paper:
            links.append({"name": "PDF", "url": f"https://arxiv.org/pdf/{paper}"})
        if code := next((q["data"]["code"] for _, q in places if q["data"].get("code")), None):
            links.append({"name": "Code", "url": code})
        out.append({
            "key": key, "kind": kind, "source_id": sid, "sources": list(dict.fromkeys(sources[s]["name"] for s, _ in places)),
            "title": p["title"], "author": p["author"], "published": p["published"].isoformat(), "first_seen": it["first_seen"].isoformat(),
            "url": p["url"] or None, "full_url": f"https://arxiv.org/pdf/{paper}" if paper else p["url"] or None, "links": links,
            "discussion": {"url": talk["discussion"], "comments": talk["comments"]} if talk else None,
            "words": d.get("words", 0) if kind != "video" else 0, "picture": any(q["image_url"] for _, q in places),
            "topics": in_title + in_text, "title_topics": in_title, "reasons": why, "blocked": blocked, "age": age,
            "body": body, "model": {k: d[k] for k in ("task", "licence", "downloads", "votes")} if kind == "model" else None, "like": ([] if kind in OPEN_KINDS else [sources[sid]["name"]]) + in_title, "_votes": votes, "_tags": tags})
    for i in out:
        net = max((taste.get(t, 0) for t in i.pop("_tags")), key=abs, default=0)
        i["reasons"].append(reason("your_choices", (net > 0) - (net < 0) + (net >= 3) - (net <= -3)))      # one answer of the reader counts, three count double
        i["score"] = max(0, min(10, sum(r["points"] for r in i["reasons"])))
    out.sort(key=lambda i: (i["score"], i["_votes"], i["published"], i["key"]), reverse=True)
    return out


def shares(slots, n):
    """The slots for n picks: the same proportions, whole numbers, and together exactly n."""
    whole = sum(s["n"] for s in slots)
    exact = [s["n"] * n / whole for s in slots]
    out = [int(x) for x in exact]
    for k in sorted(range(len(slots)), key=lambda k: out[k] - exact[k])[:n - sum(out)]:
        out[k] += 1
    return [{"kinds": s["kinds"], "n": x} for s, x in zip(slots, out, strict=True)]


def pick(items, slots, skip, max_age, min_score, strong=(), n=None, have=()):
    """At most n items. One item per source, and two papers of one kind get different topics if possible. have: keys that are in the list already and stay.
    When a kind has too few good items, the best of the others take its places. A strong interest gets at least one item, in place of the weakest."""
    n = sum(s["n"] for s in slots) if n is None else n
    picked = [i for i in items if i["key"] in have]
    good = [i for i in items if not i["blocked"] and i["key"] not in skip and i["key"] not in have and i["score"] >= min_score - 1 and i["age"] <= max_age.get(i["kind"], AGE)]

    def twice(i, got):
        return i in got or (i["kind"] not in OPEN_KINDS and any(g["source_id"] == i["source_id"] for g in got))
    for slot in shares(slots, n):
        got = [i for i in picked if i["kind"] in slot["kinds"]]
        for strict in (True, False):
            for i in good:
                if len(got) >= slot["n"] or len(picked) >= n:
                    break
                if i["kind"] not in slot["kinds"] or i["score"] < min_score or twice(i, got):
                    continue
                if strict and i["title_topics"] and any(g["title_topics"][:1] == i["title_topics"][:1] for g in got):
                    continue
                got.append(i)
                picked.append(i)
    most = {k: 2 * max(1, s["n"]) for s in shares(slots, n) for k in s["kinds"]}
    for i in good:
        if len(picked) >= n:
            break
        if i["score"] >= min_score + 2 and not twice(i, picked) and sum(p["kind"] == i["kind"] for p in picked) < most.get(i["kind"], 2):
            picked.append(i)
    for t in strong:
        if any(t in i["topics"] for i in picked):
            continue
        more = next((i for i in good if t in i["title_topics"]), None)
        weak = min((i for i in picked if i["key"] not in have and not any(x in i["topics"] for x in strong)), key=lambda i: (i["score"], i["published"]), default=None)
        if more and len(picked) >= n:
            if not weak:
                continue
            picked.remove(weak)
        if more:
            picked.append(more)
    picked.sort(key=lambda i: (i["score"], i["published"]), reverse=True)
    lead, kinds = [], set()   # the first three are of different kinds
    for i in picked:
        if i["kind"] not in kinds and len(lead) < 3:
            lead.append(i)
            kinds.add(i["kind"])
    return [i["key"] for i in lead + [i for i in picked if i not in lead]]


def catch_up(items, since, away, skip, rules):
    """The best of the days away, without points for being new."""
    fresh = [i for i in items if i["first_seen"] >= since]
    fresh.sort(key=lambda i: (i["score"] - next(r["points"] for r in i["reasons"] if r["code"] == "age"), i["published"]), reverse=True)
    return pick(fresh, rules["catchup_slots"], skip, dict.fromkeys((i["kind"] for i in fresh), away + 14), rules["min_score"] - 1)
