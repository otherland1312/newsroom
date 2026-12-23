"""Draws the pictures of the demo. All of them are made here. Needs rsvg-convert. Usage: python demo/draw.py"""
import io
import math
import random
import subprocess
from pathlib import Path

from PIL import Image

OUT = Path(__file__).parent / "pictures"
FONT = 'font-family="Inter,Helvetica,Arial,sans-serif"'
B, G, O, R, V, INK, SOFT = "#3b6fb6", "#3f9a6b", "#e08a2e", "#c8504a", "#7a5cad", "#22262b", "#7b838c"


def save(name, body, w=1200, h=675, bg="#fff"):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><rect width="{w}" height="{h}" fill="{bg}"/>{body}</svg>'
    png = subprocess.run(["rsvg-convert", "-"], input=svg.encode(), stdout=subprocess.PIPE, check=True).stdout
    Image.open(io.BytesIO(png)).convert("RGB").save(OUT / f"{name}.webp", "WEBP", quality=86)


def text(x, y, s, size=24, fill=INK, weight=400, anchor="start"):
    return f'<text x="{x}" y="{y}" {FONT} font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}">{s}</text>'


def box(x, y, w, h, title, sub="", color=B):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{color}" fill-opacity=".13" stroke="{color}" stroke-width="3"/>'
            + text(x + w / 2, y + h / 2 + (0 if sub else 8), title, 25, INK, 600, "middle") + (text(x + w / 2, y + h / 2 + 32, sub, 19, SOFT, 400, "middle") if sub else ""))


def arrow(x1, y1, x2, y2, color=INK, dash=""):
    a = math.atan2(y2 - y1, x2 - x1)
    p = " ".join(f"{x2 - 16 * math.cos(a + d):.1f},{y2 - 16 * math.sin(a + d):.1f}" for d in (.45, -.45))
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="3.5" {dash and "stroke-dasharray=" + chr(34) + dash + chr(34)}/><polygon points="{x2},{y2} {p}" fill="{color}"/>'


def cube(x, y, s, c):
    """One block in isometric view, (x, y) is its top corner."""
    a, b = s * .866, s * .5
    f = lambda pts, k: f'<polygon points="{" ".join(f"{px:.1f},{py:.1f}" for px, py in pts)}" fill="{shade(c, k)}" stroke="{shade(c, .62)}" stroke-width="1"/>'
    return f([(x, y), (x + a, y + b), (x, y + s), (x - a, y + b)], 1.12) + f([(x - a, y + b), (x, y + s), (x, y + 2 * s), (x - a, y + b + s)], .88) + f([(x + a, y + b), (x, y + s), (x, y + 2 * s), (x + a, y + b + s)], .7)


def shade(c, k):
    return "#" + "".join(f"{max(0, min(255, round(int(c[n:n + 2], 16) * k))):02x}" for n in (1, 3, 5))


def noise(seed, n=8):
    r = random.Random(seed)
    g = [[r.random() for _ in range(n + 1)] for _ in range(n + 1)]
    s = lambda t: t * t * (3 - 2 * t)

    def at(x, y):
        x, y = x * n, y * n
        i, j = min(int(x), n - 1), min(int(y), n - 1)
        u, v = s(x - i), s(y - j)
        return (g[j][i] * (1 - u) + g[j][i + 1] * u) * (1 - v) + (g[j + 1][i] * (1 - u) + g[j + 1][i + 1] * u) * v
    return at


def castle():
    r, n, out = noise(5, 4), 17, []
    h = [[1 + round(3.4 * r(x / n, y / n)) for x in range(n)] for y in range(n)]
    wall = {(x, y): 6 for x in range(5, 12) for y in range(5, 12) if x in (5, 11) or y in (5, 11)}
    wall |= {(x + dx, y + dy): 9 for x in (5, 10) for y in (5, 10) for dx in (0, 1) for dy in (0, 1)} | {(x, y): 11 for x in (7, 8, 9) for y in (7, 8, 9)}
    s = 25
    for y in range(n):
        for x in range(n):
            top = max(h[y][x], 4 if (x, y) in wall else 0)
            for z in range(max(top, wall.get((x, y), 0))):
                c = "#a9adb3" if z >= top else "#5f9e57" if z == top - 1 and top > 2 else "#4f8fc4" if top <= 2 else "#97744c"
                out.append(cube(600 + (x - y) * s * .866, 190 + (x + y) * s * .5 - z * s * .82, s, c))
    save("castle", "".join(out), bg="#eaf1f6")


def tiles():
    r, out, n, s = random.Random(3), [], 12, 50
    right = [[r.random() < .5 for _ in range(n + 1)] for _ in range(n)]
    down = [[r.random() < .5 for _ in range(n)] for _ in range(n + 1)]
    for y in range(n):
        for x in range(n):
            px, py, c = 50 + x * s, 38 + y * s, (50 + x * s + 25, 38 + y * s + 25)
            open_ = (x - 8) ** 2 + (y - 7) ** 2 < 9
            out.append(f'<rect x="{px}" y="{py}" width="{s}" height="{s}" fill="{"#f3f4f6" if open_ else "#dcebdc"}" stroke="#fff" stroke-width="2"/>')
            if open_:
                out.append(text(c[0], c[1] + 8, str(r.randint(2, 9)), 20, SOFT, 400, "middle"))
                continue
            for on, dx, dy in ((right[y][x], -25, 0), (right[y][x + 1], 25, 0), (down[y][x], 0, -25), (down[y + 1][x], 0, 25)):
                if on:
                    out.append(f'<line x1="{c[0]}" y1="{c[1]}" x2="{c[0] + dx}" y2="{c[1] + dy}" stroke="{O}" stroke-width="13" stroke-linecap="round"/>')
    out.append(text(720, 150, "Each cell keeps a list", 34, INK, 700) + text(720, 194, "of tiles that still fit.", 34, INK, 700))
    for k, t in enumerate(("1  Choose the cell with the fewest options", "2  Fix one tile", "3  Remove what does not fit next to it", "4  Repeat until the map is full")):
        out.append(text(720, 280 + k * 52, t, 23, INK))
    out.append(text(720, 540, "Numbers: options left in an open cell", 20, SOFT))
    save("tiles", "".join(out))


def terrain():
    a, b, c = noise(1, 4), noise(2, 9), noise(3, 22)
    im = Image.new("RGB", (1200, 675))
    px = im.load()
    f = lambda x, y: .6 * a(x, y) + .28 * b(x, y) + .12 * c(x, y)
    steps = [(.36, (58, 110, 165)), (.42, (92, 150, 196)), (.45, (226, 211, 163)), (.56, (122, 170, 96)), (.66, (84, 134, 78)), (.75, (140, 124, 104)), (2, (240, 242, 244))]
    for y in range(675):
        for x in range(1200):
            v, l = f(x / 1200, y / 675), f((x + 3) / 1203, (y + 3) / 678)
            k = 1 + max(-.32, min(.32, (v - l) * 16)) if v > .42 else 1
            px[x, y] = tuple(max(0, min(255, int(q * k))) for q in next(col for lim, col in steps if v < lim))
    im.save(OUT / "terrain.webp", "WEBP", quality=84)


def loop():
    s = box(70, 250, 230, 130, "Task", "with a clear end", SOFT) + box(430, 110, 280, 130, "Agent", "plans and acts", B) + box(850, 110, 270, 130, "Tools", "code, search, files", V) + box(430, 440, 280, 130, "Check", "tests decide", G) + box(850, 440, 270, 130, "Person", "approves the result", O)
    s += arrow(300, 300, 424, 200) + arrow(710, 155, 844, 155) + arrow(850, 200, 716, 200) + arrow(545, 240, 545, 434) + arrow(610, 440, 610, 246, R, "12 8") + arrow(710, 505, 844, 505, G)
    save("loop", s + text(632, 350, "fails: try again", 21, R) + text(738, 490, "passes", 21, G))


def chart():
    out = [f'<line x1="120" y1="{y}" x2="1120" y2="{y}" stroke="#e3e6ea" stroke-width="2"/>' + text(100, y + 8, f"{p}%", 21, SOFT, 400, "end") for p, y in ((0, 570), (25, 450), (50, 330), (75, 210), (100, 90))]
    for name, c, p in (("with a checker", G, [31, 44, 58, 66, 73, 78, 81]), ("alone", B, [30, 38, 45, 49, 51, 52, 52]), ("says it is done", R, [62, 75, 84, 90, 93, 95, 96])):
        pts = [(160 + n * 135, 570 - v * 4.8) for n, v in enumerate(p)]
        out.append(f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="none" stroke="{c}" stroke-width="6"/>' + "".join(f'<circle cx="{x}" cy="{y}" r="8" fill="{c}"/>' for x, y in pts) + text(pts[-1][0] + 24, pts[-1][1] + 8, name, 22, c, 700))
    save("chart", "".join(out) + "".join(text(160 + n * 135, 612, str(n + 1), 21, SOFT, 400, "middle") for n in range(7)) + text(565, 652, "hours of work", 22, INK, 400, "middle"), w=1250)


def heat():
    r, out = random.Random(8), []
    words = ["The", "bridge", "holds", "because", "each", "arch", "leans", "on", "it"]
    for y in range(9):
        for x in range(9):
            v = 0 if x > y else (.9 if (y, x) in ((8, 1), (6, 5), (3, 2), (2, 1)) else r.random() * .4)
            out.append(f'<rect x="{230 + x * 58}" y="{110 + y * 58}" width="55" height="55" rx="5" fill="{B if x <= y else "#eef0f3"}" fill-opacity="{max(.08, v) if x <= y else 1}"/>')
        out.append(text(214, 147 + y * 58, words[y], 23, INK, 400, "end") + f'<g transform="translate({262 + y * 58},98) rotate(-40)">{text(0, 0, words[y], 21)}</g>')
    out.append(text(810, 290, "“it” looks back", 36, INK, 700) + text(810, 334, "at “bridge”", 36, INK, 700) + text(810, 392, "One head of layer 14.", 23, SOFT) + text(810, 424, "Dark: strong attention", 23, SOFT))
    save("heat", "".join(out))


def bars():
    out = []
    for n, (name, v, c) in enumerate((("Small, on a phone", 61, G), ("Small, 4 bit", 58, G), ("Medium", 70, B), ("Large", 74, B), ("Large, thinking", 83, V))):
        y = 90 + n * 104
        out.append(text(330, y + 44, name, 25, INK, 400, "end") + f'<rect x="356" y="{y}" width="{v * 8}" height="66" rx="6" fill="{c}"/>' + text(356 + v * 8 + 18, y + 44, str(v), 28, INK, 700))
    save("bars", "".join(out) + text(356, 645, "Tasks solved of 100. Higher is better.", 21, SOFT))


def world():
    s = box(60, 90, 250, 130, "Frame", "what the camera sees", SOFT) + box(410, 90, 250, 130, "Encoder", "few numbers", B) + box(760, 90, 370, 130, "State now", "place, speed, objects", B)
    s += box(760, 400, 370, 130, "State next", "predicted, not drawn", G) + box(410, 400, 250, 130, "Planner", "tries 500 futures", V) + box(60, 400, 250, 130, "Action", "the best first step", O)
    s += arrow(310, 155, 404, 155) + arrow(660, 155, 754, 155) + arrow(945, 220, 945, 394, G) + arrow(760, 465, 666, 465) + arrow(410, 465, 316, 465) + arrow(185, 400, 185, 226, SOFT, "12 8")
    save("world", s + text(965, 318, "dream", 22, G) + text(205, 318, "the world answers", 21, SOFT))


def dusk(name, sky, hills, sun, seed):
    r = random.Random(seed)
    s = f'<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="{sky[0]}"/><stop offset="1" stop-color="{sky[1]}"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><circle cx="{sun[0]}" cy="{sun[1]}" r="{sun[2]}" fill="{sun[3]}"/>'
    for k, c in enumerate(hills):
        a, b, y0 = r.uniform(0, 6), r.uniform(0, 6), 330 + k * 85
        pts = " ".join(f"{x},{y0 + 46 * math.sin(x / 170 + a) + 20 * math.sin(x / 61 + b):.0f}" for x in range(0, 1210, 10))
        s += f'<polygon points="0,675 {pts} 1200,675" fill="{c}"/>'
    save(name, s)


def scatter():
    r, out = random.Random(12), ['<path d="M110 60V580H1130" fill="none" stroke="#22262b" stroke-width="3"/>']
    for k, (name, c, cx, cy) in enumerate((("tools for one job", G, 330, 230), ("general helpers", B, 660, 360), ("everything apps", R, 940, 480))):
        out += [f'<circle cx="{cx + r.gauss(0, 62):.0f}" cy="{cy + r.gauss(0, 42):.0f}" r="10" fill="{c}" fill-opacity=".6"/>' for _ in range(34)]
        out.append(text(cx, cy - 118, name, 25, c, 700, "middle"))
    save("scatter", "".join(out) + text(620, 632, "number of features", 23, INK, 400, "middle") + f'<g transform="translate(72,330) rotate(-90)">{text(0, 0, "people who come back", 23, INK, 400, "middle")}</g>')


def tree():
    out, r = [], random.Random(4)

    def grow(x, y, w, d, c):
        if d:
            for k in (-1, 1):
                nx, ny, good = x + k * w, y + 128, r.random() < .62
                col = G if good and c != R else R
                out.append(f'<line x1="{x}" y1="{y}" x2="{nx}" y2="{ny}" stroke="{col}" stroke-width="{2 + d}" stroke-opacity=".7"/>')
                grow(nx, ny, w / 2, d - 1, col)
        out.append(f'<circle cx="{x}" cy="{y}" r="{12 + 4 * d}" fill="{c}"/>')
    grow(600, 80, 290, 4, B)
    save("tree", "".join(out) + text(60, 90, "Each dot is a plan.", 26, INK, 700) + text(60, 124, "Red ones broke a test.", 23, SOFT))


def bowls():
    out, r = [], random.Random(6)
    for y in range(4):
        for x in range(7):
            cx, cy, c = 132 + x * 156, 118 + y * 148, "#d9b27c" if (x, y) != (4, 2) else R
            out.append(f'<path d="M{cx - 56},{cy} A56,54 0 0 0 {cx + 56},{cy} Z" fill="#8fa9c4"/><ellipse cx="{cx}" cy="{cy}" rx="56" ry="17" fill="#b9cbdd"/><ellipse cx="{cx}" cy="{cy}" rx="47" ry="12" fill="{c}"/>')
            out += [f'<circle cx="{cx + r.uniform(-30, 30):.0f}" cy="{cy + r.uniform(-5, 5):.0f}" r="3.5" fill="#fff" fill-opacity=".75"/>' for _ in range(5)]
    save("bowls", "".join(out), bg="#f6f1e7")


def methods():
    out = [text(70, 84, "Five ways to make a world", 36, INK, 700)]
    for n, (name, use, c, a, b) in enumerate((("Noise", "hills, clouds, caves", B, 0, 9), ("Grammars", "plants, buildings", G, 1, 7), ("Tiles", "towns, dungeons", O, 3, 8), ("Search", "levels with a goal", V, 4, 9), ("Simulation", "rivers, erosion", R, 2, 9))):
        y = 130 + n * 88
        out.append(text(70, y + 38, name, 26, INK, 700) + f'<rect x="{270 + a * 92}" y="{y}" width="{(b - a) * 92}" height="58" rx="8" fill="{c}" fill-opacity=".85"/>' + text(290 + a * 92, y + 38, use, 22, "#fff", 600))
    out += [text(270 + n * 184, 622, str(1985 + n * 9), 21, SOFT, 400, "middle") for n in range(5)]
    save("methods", "".join(out))


def plan():
    out = [f'<path d="M{x},0 V675" stroke="#3f6d9c" stroke-width="1"/>' for x in range(0, 1201, 40)] + [f'<path d="M0,{y} H1200" stroke="#3f6d9c" stroke-width="1"/>' for y in range(0, 676, 40)]
    out += [f'<path d="M-20,{560 - k * 62} C300,{480 - k * 80} 620,{700 - k * 62} 1220,{470 - k * 74}" fill="none" stroke="#7fa8d1" stroke-width="2.5" stroke-dasharray="9 8"/>' for k in range(7)]
    pts = [(330, 210), (600, 130), (860, 220), (900, 440), (640, 545), (370, 460)]
    out.append(f'<polygon points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="#fff" fill-opacity=".12" stroke="#fff" stroke-width="13"/>')
    out += [f'<circle cx="{x}" cy="{y}" r="33" fill="#24507f" stroke="#fff" stroke-width="9"/>' for x, y in pts]
    out.append('<rect x="560" y="280" width="130" height="110" fill="#24507f" stroke="#fff" stroke-width="9"/>' + text(625, 344, "keep", 24, "#fff", 600, "middle") + text(948, 226, "a tower where", 23, "#fff") + text(948, 256, "the wall bends", 23, "#fff") + text(60, 630, "dashed: height of the ground", 21, "#cfe0f1"))
    save("plan", "".join(out), bg="#24507f")


def village():
    out, s, r = [], 27, random.Random(11)
    homes = {(3, 3): ("#e9d8b4", 3), (7, 2): ("#e7b9a0", 2), (11, 4): ("#e9d8b4", 4), (4, 8): ("#c9d6c0", 2), (8, 7): ("#f0e3cc", 5), (12, 9): ("#e7b9a0", 3), (6, 12): ("#e9d8b4", 3), (10, 12): ("#c9d6c0", 2)}
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5) + r.uniform(-.5, .5)
            cx, cy = 600 + (x - y) * s * .866, 170 + (x + y) * s * .5
            out.append(cube(cx, cy, s, "#5fa8c9" if d > 8 else "#e3cf9a" if d > 7 else "#7fb069"))
            home = next(((c, h) for (a, b), (c, h) in homes.items() if a <= x <= a + 1 and b <= y <= b + 1), None)
            if home and d <= 8:
                for z in range(1, home[1] + 2):
                    out.append(cube(cx, cy - z * s, s, home[0] if z <= home[1] else "#b5533c"))
    save("village", "".join(out), bg="#eef5f7")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for f in (castle, tiles, terrain, loop, chart, heat, bars, world, scatter, tree, bowls, methods, plan, village):
        f()
    dusk("dusk", ("#2b3a67", "#f2a65a"), ("#8a5a6d", "#5d3f5e", "#3a2b48", "#1f1b30"), (820, 300, 70, "#ffe2a8"), 2)
    dusk("dawn", ("#8fc1d4", "#fbe7d0"), ("#9fb8ad", "#6d9488", "#3f6c66", "#1f4448"), (320, 240, 58, "#fff6de"), 7)
