"""Draws the picture of one real day into the start page: python3 docs/site/day.py < index.html > OUT/index.html
FOUND was counted in the running newsroom on 29 December 2026: for each kind, how many items had 0, 1, 2 ... 9 points."""
import html
import sys

FOUND = {"arxiv": [40, 81, 148, 295, 296, 144, 51, 0, 0, 0], "hf": [12, 10, 55, 59, 58, 57, 31, 18, 0, 1], "model": [0, 0, 13, 17, 10, 16, 5, 2, 0, 0],
         "article": [0, 0, 19, 11, 18, 9, 2, 1, 1, 0], "substack": [0, 7, 8, 9, 0, 6, 0, 1, 0, 0], "video": [0, 2, 7, 6, 4, 2, 3, 0, 0, 0], "hn": [3, 3, 9, 9, 10, 4, 0, 2, 0, 0]}
FAMILY = {"arxiv": "papers", "hf": "papers", "model": "models", "article": "writing", "substack": "writing", "video": "video", "hn": "talk"}      # as in web/views/tiles.js
NAME = {"arxiv": "Paper", "hf": "Paper", "model": "Model", "article": "Article", "video": "Video", "hn": "Hacker News"}
PICKS = [      # the list of that day, in its order: kind, points, title, why, address
    ("hn", 7, "Claymation with Three.js", "Title matches 3D worlds and games. 842 points on Hacker News.", "https://github.com/fournarin/claymation"),
    ("hf", 7, "RSIBench: Can AI Agents Improve Their Own Harnesses?", "Title matches agents. Listed on Hugging Face, 194 upvotes.", "https://huggingface.co/papers/2612.41450"),
    ("model", 7, "Hy4.1-flash", "Number 10 of Hugging Face’s trending models, 549 likes.", "https://huggingface.co/tencent/Hy4.1-flash"),
    ("hn", 7, "Filling arbitrary shapes with non-overlapping procedural floral patterns", "Title matches 3D worlds and games. 635 points on Hacker News.", "https://www.media.mit.edu/projects/non-overlapping-floral-patterns/overview/"),
    ("hf", 7, "Agent-Venus: Advancing the Capability-Safety Frontier in Efficient Agentic Intelligence", "Title matches agents. Listed on Hugging Face, 60 upvotes.", "https://huggingface.co/papers/2612.39625"),
    ("hf", 7, "Learning What to Remember: Dedicated Memory Writers for Long-Term AI Agents", "Title matches agents. Listed on Hugging Face, 222 upvotes.", "https://huggingface.co/papers/2612.37536"),
    ("hf", 6, "Nested-MoE: Learning a Model Family Across Memory Budgets from One Pretrained MoE", "Title matches how LLMs work. Listed on Hugging Face, 44 upvotes.", "https://huggingface.co/papers/2612.37744"),
    ("hf", 6, "ARC-AGI-3D: Benchmarking Task Execution from Abstract Goals in Simulated 3D Environments", "Title matches evals and checking. Listed on Hugging Face, 70 upvotes.", "https://huggingface.co/papers/2612.28817"),
    ("arxiv", 5, "Audit Starvation: When Budget-Constrained Oversight of LLM Agents Neglects Violation Types, and What Fixes It", "Title matches agents + evals and checking.", "https://arxiv.org/abs/2612.41276"),
    ("arxiv", 5, "SplatWorlds: Scaling Visual Environment Diversity with 3D Gaussian Splatting World Model for Generalizable Robot Manipulation", "Title matches world models + 3D worlds and games.", "https://arxiv.org/abs/2612.40948"),
    ("article", 5, "Five Basic Questions About Reward Hacking on METR Tasks", "Title matches evals and checking. One of your top sources.", "https://metr.org/notes/2026-12-19-five-basic-questions-about-reward-hacking/"),
    ("article", 5, "Story Tools: Hybrid Approach to Storyboards in Blender", "Title matches 3D worlds and games. One of your top sources.", "https://code.blender.org/2026/12/story-tools/"),
    ("video", 5, "How to Improve AI Agents With User Feedback", "Title matches agents. One of your top sources.", "https://www.youtube.com/watch?v=TSuL6Z4rEHU"),
    ("article", 4, "What I did in 2026", "One of your top sources.", "https://www.redblobgames.com/blog/2026-12-26-what-i-did-in-2026/"),
    ("video", 4, "The Year Mathematics Fell", "Text covers evals and checking. One of your top sources.", "https://www.youtube.com/watch?v=CPYJvyDx9QE")]


def runs(points, wide):
    """The items with these points that were not picked, row by row in a block that is `wide` squares wide: (family, x, y, width, height) in squares."""
    at, out = 0, []
    for kind, counts in FOUND.items():
        n = counts[points] - sum(p[0] == kind and p[1] == points for p in PICKS)
        while n > 0:
            x, y = at % wide, at // wide
            w, h = (wide, n // wide) if x == 0 and n >= wide else (min(n, wide - x), 1)
            out.append((FAMILY[kind], x, y, w, h))
            at, n = at + w * h, n - w * h
    return out, -(-at // wide)


def figure(name, up):
    """up: columns from the ground, for a wide window. Otherwise rows, for a phone."""
    s, wide, tile, gap = (9, 12, 4, 14) if up else (8, 38, 5, 12)
    blocks = [(p, *runs(p, wide), [k for k, x in enumerate(PICKS) if x[1] == p]) for p in range(10)]
    per, high = wide // tile, lambda n, t: n + -(-t // (wide // tile)) * tile
    width = 10 * wide * s + 9 * gap if up else wide * s + 20
    ground = max(high(n, len(k)) for _, _, n, k in blocks) * s
    svg, buttons, top = [], [], 0
    for p, rects, n, picks in blocks:
        left = p * (wide * s + gap) if up else 20
        for fam, x, y, w, h in rects:
            yy = ground - (y + h) * s if up else top + (y + -(-len(picks) // per) * tile) * s
            svg.append(f'<rect class="{fam}" x="{left + x * s}" y="{yy}" width="{w * s}" height="{h * s}"/>')
        for j, k in enumerate(picks):
            x, row = left + j % per * tile * s, j // per
            y = ground - (n + (row + 1) * tile) * s if up else top + row * tile * s
            buttons.append((k, x, y, tile * s))
        svg.append(f'<text x="{left if up else 0}" y="{ground + 20 if up else top + 12}">{p}{" points" if up and p == 0 else ""}</text>')
        top += high(n, len(picks)) * s + gap
    height = ground + 26 if up else top
    pct = lambda a, b: f"{100 * a / b:.3f}%"
    # the lines of the grid cut the areas into squares. In columns the grid begins anew in each column.
    lines = "".join(f'<path class="cut" d="{"".join(f"M{o + i * s} 0V{ground}" for i in range(wide + 1))}"/>' for o in (range(0, width, wide * s + gap))) if up else f'<path class="cut" d="{"".join(f"M{20 + i * s} 0V{height}" for i in range(wide + 1))}"/>'
    if up:
        lines += f'<path class="cut" d="{"".join(f"M0 {y}H{width}" for y in range(ground % s, ground + 1, s))}"/>'
    else:
        t, d = 0, ""
        for _, _, n, k in blocks:
            r = high(n, len(k))
            d += "".join(f"M20 {t + i * s}H{width}" for i in range(r + 1))
            t += r * s + gap
        lines += f'<path class="cut" d="{d}"/>'
    b = "".join(f'<button type="button" data-n="{k}" class="{FAMILY[PICKS[k][0]]}" style="left:{pct(x, width)};top:{pct(y, height)};width:{pct(w, width)};height:{pct(w, height)}" aria-label="{html.escape(PICKS[k][2])}"></button>'
                for k, x, y, w in sorted(buttons))
    return f'<div class="day {name}"><svg viewBox="0 0 {width} {height}" aria-hidden="true">{"".join(svg)}{lines}</svg>{b}</div>'


def item(k):
    kind, points, title, why, url = PICKS[k]
    return f'<li class="{FAMILY[kind]}{" long" if len(title) > 60 else ""}" id="pick-{k}"><p class="kind">{NAME[kind]}</p><p class="t"><a href="{url}">{html.escape(title)}</a></p><p>{why}</p><p class="pts">{points} points</p></li>'


found = sum(map(sum, FOUND.values()))
page = sys.stdin.read()
for mark, text in {"DAY": figure("up", True) + figure("across", False), "PICKS": "".join(map(item, range(len(PICKS)))), "FOUND": f"{found:,}", "PICKED": str(len(PICKS))}.items():
    if f"<!--{mark}-->" not in page:
        sys.exit(f"index.html has no place for {mark}")
    page = page.replace(f"<!--{mark}-->", text)
sys.stdout.write(page)
