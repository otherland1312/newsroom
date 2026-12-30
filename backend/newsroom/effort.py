"""What the work of the model needs, measured. From it comes what the page says before something is made (R-POST-10).

@relation(R-POST-10, scope=file)
"""
from . import db

GUESS = {"quick poster": (25_000, 60), "full poster": (90_000, 300)}      # tokens and seconds, until something is measured
LAST = 30


def note(what, key, end, seconds):
    with db.pool.connection() as c:
        c.execute("insert into effort (what, item_key, read, written, worth, seconds, model) values (%s,%s,%s,%s,%s,%s,%s)", [what, key, end.read, end.written, end.worth, seconds, end.model])


def typical():
    """For each kind of work the middle of the last ones. n = 0: only a guess."""
    with db.pool.connection() as c:
        got = {r["what"]: r for r in c.execute("""select what, count(*) as n, percentile_cont(0.5) within group (order by read + written) as tokens, percentile_cont(0.5) within group (order by seconds) as seconds,
            percentile_cont(0.5) within group (order by worth) as worth from (select *, row_number() over (partition by what order by id desc) as nth from effort where read + written > 0) x where nth <= %s group by what""", [LAST])}
    return {w: {"tokens": round(got[w]["tokens"]), "seconds": round(got[w]["seconds"]), "worth": round(float(got[w]["worth"]), 3), "n": got[w]["n"]} if w in got else {"tokens": t, "seconds": s, "worth": 0, "n": 0} for w, (t, s) in GUESS.items()}


def of_items(keys):
    with db.pool.connection() as c:
        return {r["item_key"]: r["tokens"] for r in c.execute("select item_key, sum(read + written)::int as tokens from effort where item_key = any(%s) and what like '%%poster' group by item_key", [keys])}
