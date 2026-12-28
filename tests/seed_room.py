"""Prepares the demo items for the browser tests: nothing is starred or asked yet, and there is one room. No internet, no Claude."""
import json

from newsroom import db, rooms, settings
from psycopg.types.json import Jsonb

PAPER = ("arxiv", "hf")
db.migrate()      # the template may be older than the program
db.pool.open()
with db.pool.connection() as c:
    for t in ("room", "message", "reading", "item_state"):
        c.execute(f"delete from {t}")
    l = c.execute("""select distinct on (i.key) i.key, p.title, p.url, p.published::text, p.author, p.body, s.kind, (select count(*) from figure f where f.item_key = i.key) as figs
        from item i join place p on p.item_key = i.key join source s on s.id = p.source_id where s.kind in ('article','arxiv','hf','video','substack') and p.url <> '' order by i.key""").fetchall()
    l.sort(key=lambda r: (-min(r["figs"], 1), r["key"]))
    l = [r for r in l if r["kind"] in PAPER][:5] + [r for r in l if r["kind"] not in PAPER][:6]
    rid = c.execute("""insert into room (name, goal, state, chosen, intro, missing, questions, words, looked_at) values ('Agents that work', 'I want to know what makes agents reliable.', 'ready', true,
        'Agents are programs in which a model decides the next step. The first ones appeared in 2023. Since then the main questions are how to check their work and how much freedom they get.', 'Nothing here is about cost.', %s, %s, 97) returning id""",
                    [["How do people check the work of agents?", "What do the critics say?"], ["agent", "agentic*"]]).fetchone()["id"]
    c.execute("insert into item (key) values (%s)", [f"room:{rid}"])
    for n, (title, why, some) in enumerate([("Start here", "Three sources that give the best way in.", l[4:7]), ("How they are checked", "What counts as proof that it works?", l[:4]), ("Critical voices", "What goes wrong, and why.", l[7:])]):
        c.execute("insert into room_part values (%s,%s,%s,%s)", [rid, n, title, why])
        for m, r in enumerate(some):
            f = {"citations": 40 * m} if r["kind"] in PAPER else {"hn": 300 + m}
            rooms.put(c, r["key"], {**r, "kind": "arxiv" if r["kind"] in PAPER else "video" if r["kind"] == "video" else "article", "facts": f, "published": "2021-06-05" if m else r["published"]})
            c.execute("insert into room_item values (%s,%s,%s,%s,%s,%s)", [rid, r["key"], n, m, "It explains the idea with a small example that you can try. The later sources build on it.", Jsonb(f)])
    settings.CACHE.mkdir(parents=True, exist_ok=True)
    for r in c.execute("select distinct data->>'discussion' as url from place where data ? 'discussion'").fetchall():      # so that a discussion can be shown without internet
        n = r["url"].split("=")[-1]
        many = [{"id": k, "by": f"person{k}", "at": "2026-12-20T10:00:00Z", "text": [["text", "A remark that is long enough to fill a line on the page, and more. " * 4]], "below": [], "answers": 0} for k in range(12)]
        bob = {"id": 98, "by": "bob", "at": "2026-12-20T11:00:00Z", "text": [["text", "<b>No</b>, see https://example.org/proof."], ["code", "a = 1\n  b = 2"]], "below": [], "answers": 0}
        (settings.CACHE / f"talk-{n}.json").write_text(json.dumps({"url": r["url"], "title": "A discussion", "points": 10, "by": "ann", "count": 14, "cut": False, "comments": [*many, {"id": 99, "by": "ann", "at": "2026-12-20T10:00:00Z", "text": [["text", "> quoted"]], "below": [bob], "answers": 1}]}))
with db.pool.connection() as c:
    d = c.execute("insert into room_data (room_id, name, url, why, body) values (%s,'Tests passed','https://data.org/tests.json','how it goes',%s) returning id", [rid, json.dumps({"month": list(range(1, 13)), "passed": [3, 5, 9, 14, 18, 25, 31, 38, 44, 52, 57, 63]})]).fetchone()["id"]
    x = c.execute("""insert into room_exhibit (room_id, title, wish, data, state, html) values (%s,'Tests passed each month','a line',%s,'ready',%s) returning id""", [rid, [d], """<svg id="s" viewBox="0 0 800 260" role="img" aria-label="A line that rises"></svg><button data-ask="Why does it rise?">Why?</button> <label>Month <input id="m" type="range" min="1" max="12"></label>
<script>const d=DATA[0].data,X=i=>40+i*64,Y=v=>230-v*3.2;document.querySelector('#s').innerHTML='<path fill="none" stroke="var(--c1)" stroke-width="4" d="M'+d.passed.map((v,i)=>X(i)+' '+Y(v)).join('L')+'"/><text x="'+X(11)+'" y="'+(Y(63)-12)+'" text-anchor="end" fill="var(--ink)" font-size="22">'+d.passed.at(-1)+' tests</text>'</script>"""]).fetchone()["id"]
    k = [r["item_key"] for r in c.execute("select item_key from room_item where room_id = %s and part = 0 order by position", [rid])]
    c.execute("update room_part set blocks = %s where room_id = %s and position = 0", [Jsonb([{"text": "First see how it went. Then read the sources, the easy one first:\n- one\n- two\nThen go on."}, {"exhibit": x}, *[{"item": i} for i in k]]), rid])
db.pool.close()
