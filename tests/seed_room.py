"""A room for the browser tests, made from items that the test database has already. No internet, no Claude."""
from newsroom import db, rooms
from psycopg.types.json import Jsonb

db.pool.open()
with db.pool.connection() as c:
    l = c.execute("""select distinct on (i.key) i.key, p.title, p.url, p.published::text, p.author, p.body, s.kind, (select count(*) from figure f where f.item_key = i.key) as figs
        from item i join place p on p.item_key = i.key join source s on s.id = p.source_id where s.kind in ('article','arxiv','hf','video','substack') and p.url <> '' order by i.key""").fetchall()
    l.sort(key=lambda r: (-min(r["figs"], 1), r["key"]))
    l = [r for r in l if r["key"].startswith("arxiv:")][:5] + [r for r in l if not r["key"].startswith("arxiv:")][:6]
    rid = c.execute("""insert into room (name, goal, state, chosen, intro, missing, questions, words, looked_at) values ('Agents that work', 'I want to know what makes agents reliable.', 'ready', true,
        'Agents are programs in which a model decides the next step. The first ones appeared in 2023. Since then the main questions are how to check their work and how much freedom they get.', 'Nothing here is about cost.', %s, %s, 97) returning id""",
                    [["How do people check the work of agents?", "What do the critics say?"], ["agent", "agentic*"]]).fetchone()["id"]
    c.execute("insert into item (key) values (%s)", [f"room:{rid}"])
    for n, (title, why, some) in enumerate([("Start here", "Three sources that give the best way in.", l[4:7]), ("How they are checked", "What counts as proof that it works?", l[:4]), ("Critical voices", "What goes wrong, and why.", l[7:])]):
        c.execute("insert into room_part values (%s,%s,%s,%s)", [rid, n, title, why])
        for m, r in enumerate(some):
            f = {"citations": 40 * m} if r["key"].startswith("arxiv:") else {"hn": 300 + m}
            rooms.put(c, r["key"], {**r, "kind": "arxiv" if r["key"].startswith("arxiv:") else "video" if r["kind"] == "video" else "article", "facts": f, "published": "2021-06-05" if m else r["published"]})
            c.execute("insert into room_item values (%s,%s,%s,%s,%s,%s)", [rid, r["key"], n, m, "It explains the idea with a small example that you can try. The later sources build on it.", Jsonb(f)])
db.pool.close()
