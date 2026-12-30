"""Move the data of the first version (files) into the database: python -m newsroom.move <data folder>

@relation(R-HOST-5, scope=file)
"""
import json
import sys
from pathlib import Path

from psycopg.types.json import Jsonb

from .db import migrate, pool
from .fetch import seed


def move(folder):
    def load(n, d):
        p = Path(folder) / n
        return json.loads(p.read_text()) if p.exists() else d
    items, state, meta = load("items.json", {}), load("state.json", {}), load("meta.json", {"editions": {}})
    names = {"star": "star", "seen": "done", "hide": "hidden", "nb": "queued", "sent": "sent"}
    with pool.connection() as c:
        known = {r["id"] for r in c.execute("select id from source")}
        for k, it in items.items():
            c.execute("insert into item (key, first_seen) values (%s,%s) on conflict (key) do update set first_seen = least(item.first_seen, excluded.first_seen)", [k, it["first"]])
            for sid, p in it["places"].items():
                if sid not in known:
                    continue
                d = {n: p[n] for n in ("votes", "comments", "rank", "task", "trending", "code") if n in p}
                if p.get("words"):
                    d["words"] = p["words"]
                if p.get("talk"):
                    d["discussion"] = p["talk"]
                if "rank" in p:
                    d |= {"downloads": 0, "licence": ""}
                c.execute("""insert into place (item_key, source_id, title, url, published, author, body, image_url, data) values (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                    on conflict do nothing""", [k, sid, p["title"], p["url"], p["date"], p.get("by") or "", p.get("text") or "", p.get("img"), Jsonb(d)])
        n = 0
        for k, v in state.items():
            if k in items:
                f = [bool(v.get(o)) for o in names]
                c.execute(f"insert into item_state (item_key, {', '.join(names.values())}) values (%s,%s,%s,%s,%s,%s) on conflict do nothing", [k, *f])
                n += 1
        for day, keys in meta["editions"].items():
            for i, k in enumerate(k for k in keys if k in items):
                c.execute("insert into edition (day, position, item_key) values (%s,%s,%s) on conflict do nothing", [day, i, k])
    return {"items": len(items), "state": n, "state_in_file": len(state), "days": len(meta["editions"])}


if __name__ == "__main__":
    migrate()
    pool.open()
    seed()
    print(move(sys.argv[1]))
    pool.close()
