"""Hot topics (R-TOP): what many outlets write about at the same time. Plain counting of words, no model.

@relation(R-TOP-1, R-TOP-3, scope=file)
"""
import collections
import math
import re
import unicodedata

STOP = set("""a about above after again against ago all almost also amid among an and another any are around as ask asks at away back be became because been before behind being best between beyond big both but by call calls came can cannot case change city come comes could country cut cuts day days dead deal deals december despite did do does doing don done down due during each early east end ends even ever every expert experts eve explained face faces fall far few find finds first five five-year for four free from full get gets getting give gives go goes going good got government group had hard has have having he head help helps her here high him his hit hits hold home hopes how i if in inside into is it its january just keep key know last late latest launch launches law leader leaders leads least leave left less let life like live long look looks lost low made major make makes making man many may me men might million billion minister month months more most move much must my name national near need needs never new news next no north not november now of off official officials on once one only open or order orders other our out over own part past pay people per place plan plans play police power president put quarter question questions rate read real report reports review right rise rises risk rule rules run runs said say says see seen set sets seven she should show shows since six small so some south still stop such sunday monday tuesday wednesday thursday friday saturday take takes taking talk talks tell ten test than that the their them then there these they thing things this those though thousands three through time times to today together told too top total turn turns two under until up update us use used using very video wants want warn warns warning was watch way we week weeks well were west what when where which while who whose why will win wins with without woman women work working world would year years yet you your 2026 2027 2025 photos podcast briefing newsletter opinion analysis exclusive amp say year-old end-of-year christmas holiday holidays""".split())
WORD = re.compile(r"[a-z0-9][a-z0-9&'-]*[a-z0-9]|[a-z0-9]")
SAME = {"russian": "russia", "ukrainian": "ukraine", "israeli": "israel", "chinese": "china", "american": "america", "iranian": "iran", "syrian": "syria", "japanese": "japan", "indian": "india", "german": "germany", "french": "france", "turkish": "turkey", "british": "britain", "korean": "korea", "venezuelan": "venezuela", "palestinian": "palestine", "african": "africa", "european": "europe", "ai": "ai", "strikes": "strike", "tariffs": "tariff"}


def words(text):
    t = unicodedata.normalize("NFKD", text.replace("’", "'")).encode("ascii", "ignore").decode().lower().replace("u.s.", "america").replace("u.k.", "britain")
    out = []
    for x in WORD.findall(t):
        x = re.sub(r"'s?$|'s$", "", x)
        if x in STOP or len(x) < 2 or x.isdigit():
            continue
        x = SAME.get(x) or (x[:-1] if len(x) > 4 and x.endswith("s") and not x.endswith(("ss", "us", "is")) else x)
        out.append(SAME.get(x, x))
    return out


def vectors(heads):
    raw = []
    for h in heads:
        v = collections.Counter()
        for x in words(h["title"]):
            v[x] += 1.0
        for x in set(words(h["body"][:240])):
            v[x] += 0.35
        raw.append(v)
    seen = collections.Counter(x for v in raw for x in v)
    n = len(heads)
    out = []
    for v in raw:
        v = {x: min(c, 1.6) * math.log(1 + n / seen[x]) for x, c in v.items() if seen[x] > 1}
        size = math.sqrt(sum(c * c for c in v.values())) or 1
        out.append({x: c / size for x, c in v.items()})
    return out


def cosine(a, b):
    if len(a) > len(b):
        a, b = b, a
    return sum(c * b[x] for x, c in a.items() if x in b)


def groups(heads, enough=0.30):
    """Average linking: two groups join as long as their headlines are alike on average."""
    v = vectors(heads)
    places = collections.defaultdict(list)
    for n, x in enumerate(v):
        for w in x:
            places[w].append(n)
    pairs = collections.defaultdict(float)
    for w, ns in places.items():
        if len(ns) <= max(12, len(heads) * .12):
            for i, a in enumerate(ns):
                for b in ns[i + 1:]:
                    pairs[a, b] += v[a][w] * v[b][w]
    of = list(range(len(heads)))
    members = {n: [n] for n in of}
    total = {n: dict(v[n]) for n in of}
    for (a, b), s in sorted(pairs.items(), key=lambda p: -p[1]):
        if s < enough * .8:
            break
        a, b = of[a], of[b]
        if a == b:
            continue
        if cosine(total[a], total[b]) / (len(members[a]) * len(members[b])) < enough * .72:
            continue
        for m in members[b]:
            of[m] = a
        members[a] += members.pop(b)
        for w, c in total.pop(b).items():
            total[a][w] = total[a].get(w, 0) + c
    return [(ms, total[k], v) for k, ms in members.items()]


def core(ms, middle, v):
    """The words that hold a group together, and the headlines that have at least two of them."""
    while True:
        spread = {w: sum(w in v[m] for m in ms) for w in middle}
        strong = {w for w in sorted(middle, key=lambda w: -middle[w])[:8] if spread[w] >= max(2, len(ms) * .4)}
        good = [m for m in ms if len(strong & v[m].keys()) >= 2]
        if len(good) == len(ms) or len(good) < 2:
            return good if len(good) >= 2 and len(strong) >= 2 else [], middle
        ms, middle = good, collections.Counter()
        for m in ms:
            middle.update(v[m])


def stories(heads, least=2):
    """heads: outlet, country, grp, title, url, published, body. The best first."""
    out = []
    for ms, middle, v in groups(heads):
        ms, middle = core(ms, middle, v)
        outlets = {heads[m]["outlet"] for m in ms}
        if len(outlets) < least:
            continue
        ms = sorted(ms, key=lambda m: -cosine(v[m], middle))
        size = lambda g: len({heads[m]["outlet"] for m in ms if heads[m]["grp"] == g}) / {"world": 1.4}.get(g, 1)      # there are more outlets for the world
        first, used = [], set()
        for m in ms:
            if heads[m]["outlet"] not in used:
                used.add(heads[m]["outlet"])
                first.append(m)
        out.append({"title": heads[ms[0]]["title"], "grp": max(sorted({heads[m]["grp"] for m in ms}), key=size), "outlets": len(outlets),
                    "countries": sorted({heads[m]["country"] for m in ms}), "headlines": [heads[m] for m in first], "all": [heads[m] for m in ms],
                    "words": [w for w, _ in sorted(middle.items(), key=lambda x: -x[1])[:6]]})
    return sorted(out, key=lambda s: (-s["outlets"], -len(s["countries"])))
