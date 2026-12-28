"""Tests need a throwaway database: NEWSROOM_DATABASE, default port 55432 on this machine. Nothing here uses the internet."""
import os
import tempfile
import threading

os.environ.setdefault("NEWSROOM_DATABASE", "postgresql://newsroom:newsroom@127.0.0.1:55432/newsroom")
assert "55432" in os.environ["NEWSROOM_DATABASE"], "tests delete all data: use the test database only"
os.environ.update(NEWSROOM_FETCH_EVERY="0", NEWSROOM_READER="me@example.org", NEWSROOM_HOSTS="testserver,localhost",
                  NEWSROOM_CACHE=tempfile.mkdtemp())
import psycopg
import pytest
from fastapi.testclient import TestClient
from newsroom import api, db, settings

ME = {"tailscale-user-login": "me@example.org"}


@pytest.fixture()
def client(monkeypatch):
    with psycopg.connect(settings.DATABASE, autocommit=True) as c:
        c.execute("drop schema public cascade; create schema public")
    db.pool = api.pool = None
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool
    from newsroom import ask, fetch, figures, rooms, today, topics
    p = ConnectionPool(settings.DATABASE, min_size=1, max_size=6, open=False, kwargs={"row_factory": dict_row})
    for m in (db, api, fetch, today, topics, ask, rooms, figures):
        monkeypatch.setattr(m, "pool", p)
    with TestClient(api.app, headers=ME) as t:
        yield t
        prepared()


def prepared():
    """Waits until no poster is being prepared."""
    for t in threading.enumerate():
        if t.name == "prepare":
            t.join(20)


@pytest.fixture()
def net(monkeypatch):
    """Replace all adapters. net[source id] = list of items, or an error. Others deliver nothing."""
    from newsroom import fetch
    answers = {}

    def get(source, rules):
        a = answers.get(source["id"], [])
        if isinstance(a, Exception):
            raise a
        return [dict(x) for x in a]
    from newsroom.sources import adapters
    monkeypatch.setattr(fetch, "adapters", lambda: dict.fromkeys(adapters(), get))
    return answers
