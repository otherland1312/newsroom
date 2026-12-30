"""Connection pool and migrations. A migration runs in one transaction: all of it or nothing.

@relation(R-HOST-8, R-QUA-2, scope=file)
"""
import re
import sys

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from . import settings

pool = ConnectionPool(settings.DATABASE, min_size=1, max_size=10, open=False, kwargs={"row_factory": dict_row})


def migrate(target=None):
    """Bring the database to the target version, up or down. Returns the version."""
    files = {}
    for f in (settings.ROOT / "migrations").glob("*.sql"):
        m = re.fullmatch(r"(\d+)_\w+\.(up|down)\.sql", f.name)
        files.setdefault(int(m[1]), {})[m[2]] = f
    target = max(files) if target is None else target
    with psycopg.connect(settings.DATABASE) as c:
        c.execute("select pg_advisory_xact_lock(7701)")
        c.execute("create table if not exists migration (version integer primary key, at timestamptz not null default now())")
        have = {r[0] for r in c.execute("select version from migration")}
        for v in sorted(set(files) - have):
            if v <= target:
                c.execute(files[v]["up"].read_text())
                c.execute("insert into migration (version) values (%s)", [v])
        for v in sorted((v for v in have if v > target), reverse=True):
            c.execute(files[v]["down"].read_text())
            c.execute("delete from migration where version = %s", [v])
    return target


if __name__ == "__main__":
    print("database version", migrate(int(sys.argv[1]) if len(sys.argv) > 1 else None))
