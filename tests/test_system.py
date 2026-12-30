"""The system as a whole: its interface, its backup, a crash, messages, and what leaves the machine."""
import io
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import psycopg
import pytest
from newsroom import db, fetch, settings, web_get
from test_background import P, V, hn
from test_sources import ARXIV

HERE = Path(__file__).parent
RECORD = HERE / "interface.json"
SECRETS = ("sk-ant-test-key-in-backup", "mailbox-test-password")


def fill(client, net):
    net["hamel"] = [P("Agent evals", "https://hamel.dev/1", body="text " * 90), P("Post", "https://hamel.dev/2")]
    net["hn"] = [hn("Agent evals", "https://hamel.dev/1")]
    fetch.fetch_all()
    client.patch(V + "/state", json={"changes": {"url:hamel.dev/1": {"star": True, "queued": True}}})
    client.post(V + "/remarks", json={"text": "a private remark", "place": {"page": "today"}, "item_key": "url:hamel.dev/1"})
    client.post(V + "/ideas", json={"title": "a private idea", "body": "## Idea"})
    client.post(V + "/interests", json={"name": "Boats", "words": ["sailing"]})


# ---------- the interface ----------

def fields(x):
    if isinstance(x, list):
        return {"each": fields(x[0])} if x and isinstance(x[0], dict) else {}
    return {k: fields(v) if k not in ("state", "place", "data") else {} for k, v in x.items()} if isinstance(x, dict) else {}


def lost(old, new, at=""):
    return [at + k for k in old if k not in new] + [m for k in old if k in new for m in lost(old[k], new[k], at + k + ".")]


def interface(client):
    """Every request with what it takes and must have, and what the lists answer."""
    d, out = client.get(V + "/docs.json").json(), {}
    for path, ways in d["paths"].items():
        for way, x in ways.items():
            if not path.startswith(V):
                continue
            ref = x.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {}).get("$ref", "").rsplit("/", 1)[-1]
            body = d["components"]["schemas"].get(ref, {})
            out[f"{way.upper()} {path}"] = {"query": sorted(p["name"] for p in x.get("parameters", [])), "must": sorted([p["name"] for p in x.get("parameters", []) if p.get("required")] + body.get("required", [])),
                                            "body": sorted(body.get("properties", {}))}
    for path in ("/newsroom", "/sources", "/remarks", "/ideas", "/interests", "/preference", "/rooms", "/topics"):
        r = client.get(V + path)
        assert r.status_code == 200, path
        out[f"GET {V}{path}"]["answer"] = fields(r.json())
    return out


def test_older_views_keep_working(client, net):
    """tests/interface.json is what views and apps rely on. New things may come, nothing may go. NEWSROOM_RECORD=1 adds the new ones.

    @relation(R-ARC-1, R-ARC-7, scope=function)
    """
    fill(client, net)
    now = interface(client)
    if os.environ.get("NEWSROOM_RECORD") or not RECORD.exists():
        RECORD.write_text(json.dumps(now, indent=1, sort_keys=True) + "\n")
    old = json.loads(RECORD.read_text())
    assert client.get(V + "/newsroom").json()["api"] == 1
    for name, o in old.items():
        assert name in now, f"{name} is gone"
        n = now[name]
        assert set(o["query"]) <= set(n["query"]) and set(o["body"]) <= set(n["body"]), f"{name} takes less than before"
        assert set(n["must"]) <= set(o["must"]), f"{name} asks for more than before"
        assert lost(o.get("answer", {}), n.get("answer", {})) == [], f"{name} answers less than before"
    assert sorted(now) == sorted(old), "new requests: record them with NEWSROOM_RECORD=1"


def test_views_use_only_the_interface():
    """@relation(R-ARC-1, R-ARC-3, scope=function)"""
    web = settings.WEB
    for f in [*web.glob("js/*.js"), *web.glob("views/*.js")]:
        t = f.read_text()
        other = [x for x in re.findall(r"(?:fetch|EventSource)\(\s*['\"`](/[^'\"`]*)", t) if not x.startswith((V + "/", "/lib/")) and x not in ("/views.json", "/changes.txt")]
        assert other == [], f.name
    names = {f.stem for f in web.glob("views/*.js")}
    for f in web.glob("views/*.js"):
        assert "fetch(" not in f.read_text(), f"{f.name} must get its items from the shell"
        others = {m for m in re.findall(r"from\s+['\"][^'\"]*?([\w-]+)\.js['\"]", f.read_text())} & names - {f.stem}
        assert not others, f"{f.name} needs the view {others}"


def test_background_without_views(client, net, monkeypatch, tmp_path):
    """@relation(R-ARC-2, R-ARC-3, scope=function)"""
    monkeypatch.setattr(settings, "WEB", tmp_path)
    fill(client, net)
    answer = client.get(V + "/newsroom")
    assert answer.json()["today"] and not re.search(r"<(div|p|span|b|a|li|h\d)\b|class=", answer.text)
    assert client.get("/views.json").json() == []
    (tmp_path / "views").mkdir()
    (tmp_path / "views" / "probe.js").write_text("export const view = {id: 'probe'}")      # one new file is enough
    assert client.get("/views.json").json() == ["/views/probe.js"] and client.get("/views/probe.js").status_code == 200


# ---------- nothing gets lost ----------

def test_confirmed_changes_survive_a_crash(client, net):
    """@relation(R-QUA-2, scope=function)"""
    net["hamel"] = [P(f"Post {n}", f"https://hamel.dev/{n}") for n in range(400)]
    fetch.fetch_all()
    port = 8790
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "newsroom.api:app", "--port", str(port), "--log-level", "error"], cwd=HERE.parent / "backend", start_new_session=True,
                         env=os.environ | {"NEWSROOM_DEV": "1", "NEWSROOM_OFFLINE": "1", "NEWSROOM_FETCH_EVERY": "0", "NEWSROOM_HOSTS": "localhost"})
    sure = []
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://localhost:{port}/health", timeout=2).close()
                break
            except OSError:
                time.sleep(0.1)

        def write():
            for n in range(400):
                r = urllib.request.Request(f"http://localhost:{port}{V}/state", json.dumps({"changes": {f"url:hamel.dev/{n}": {"star": True}}}).encode(), {"content-type": "application/json"}, method="PATCH")
                try:
                    urllib.request.urlopen(r, timeout=5).close()
                except OSError:
                    return
                sure.append(f"url:hamel.dev/{n}")
        t = threading.Thread(target=write)
        t.start()
        while len(sure) < 25 and t.is_alive():
            time.sleep(0.005)
        os.killpg(p.pid, signal.SIGKILL)      # in the middle of the writes
        t.join(10)
    finally:
        if p.poll() is None:
            os.killpg(p.pid, signal.SIGKILL)
        p.wait()
    assert 25 <= len(sure) < 400
    state = client.get(V + "/newsroom").json()["state"]
    assert [k for k in sure if not state.get(k, {}).get("star")] == []
    with psycopg.connect(settings.DATABASE) as c:
        assert c.execute("show synchronous_commit").fetchone()[0] == "on" and c.execute("show fsync").fetchone()[0] == "on"      # a power cut


# ---------- backup ----------

def tables():
    with psycopg.connect(settings.DATABASE) as c:
        names = [r[0] for r in c.execute("select tablename from pg_tables where schemaname = 'public' order by 1")]
        return {n: sorted(str(r[0]) for r in c.execute(f"select t::text from \"{n}\" t")) for n in names}


@pytest.mark.skipif(not shutil.which("docker"), reason="needs the test container")
def test_backup_into_an_empty_database(client, net, claude_key):
    """@relation(R-HOST-6, R-ASK-7, R-BOX-4, scope=function)"""
    fill(client, net)
    before, name, box = tables(), settings.DATABASE.rsplit("/", 1)[1], "newsroom-test-db"

    def inside(*a, **k):
        return subprocess.run(["docker", "exec", *[y for x in k.pop("env", {}).items() for y in ("-e", "=".join(x))], box, *a], check=True, capture_output=True, **k).stdout
    folder = "/backups"
    inside("mkdir", "-p", folder)
    subprocess.run(["docker", "cp", str(HERE.parent / "deploy" / "backup.sh"), f"{box}:/tmp/backup.sh"], check=True, capture_output=True)
    file = inside("bash", "/tmp/backup.sh", "now", env={"PGUSER": "newsroom", "PGDATABASE": name}).decode().strip()
    try:
        assert file.startswith(folder) and not any(s.encode() in inside("pg_restore", "-f", "-", file) for s in SECRETS)
        with psycopg.connect(settings.DATABASE, autocommit=True) as c:
            c.execute("drop schema public cascade; create schema public")
        assert tables() == {}
        inside("pg_restore", "-U", "newsroom", "-d", name, "--exit-on-error", "--clean", "--if-exists", file)
    finally:
        inside("rm", "-f", file)
    assert tables() == before and len(before["remark"]) == 1 and len(before["idea"]) == 1
    db.migrate()      # the version of the restored data is known
    text = (HERE.parent / "deploy" / "backup.sh").read_text()
    assert int(re.search(r"-mtime \+(\d+) -delete", text)[1]) >= 30


@pytest.fixture()
def claude_key(monkeypatch, tmp_path):
    for n, (s, what) in enumerate(zip(SECRETS, ("AI_SECRET", "INBOX_SECRET"))):
        (tmp_path / str(n)).write_text(s)
        monkeypatch.setattr(settings, what, tmp_path / str(n))


# ---------- the server ----------

def test_service_settings():
    """@relation(R-HOST-1, R-HOST-3, R-HOST-7, scope=function)"""
    t = (HERE.parent / "deploy" / "compose.yaml").read_text()
    app = t.split("\n  app:")[1].split("\n  backup:")[0]
    assert t.count("restart: unless-stopped") == 3
    assert re.findall(r"ports: (\[.*?\])", t) == ['["127.0.0.1:8770:8000"]'] and "ports:" in app      # no other door
    assert settings.PICTURE_BYTES <= 2_000_000_000 and "max-size" in t


@pytest.mark.parametrize("trouble, words", [("sources", "No source has answered"), ("disk", "GB free"), ("", None)])
def test_one_message_when_something_is_wrong(client, net, monkeypatch, trouble, words):
    """@relation(R-HOST-9, R-HOST-7, scope=function)"""
    from newsroom import figures, topics
    told, rounds = [], []
    fetch.fetch_all()
    with db.pool.connection() as c:
        c.execute("update source set last_try = now(), last_ok = now() - interval '%s hours'" % (30 if trouble == "sources" else 1))
    monkeypatch.setattr(fetch, "tell", lambda title, text: told.append(text))
    monkeypatch.setattr(settings, "FETCH_EVERY", 10**6)
    monkeypatch.setattr(settings, "DISK_WARN", 10**18 if trouble == "disk" else 0)
    monkeypatch.setattr(topics, "due", lambda: False)
    monkeypatch.setattr(figures, "look_all", lambda: None)

    class Stop:
        def is_set(self):
            return len(rounds) == 3

        def wait(self, s):
            rounds.append(s)
    fetch.loop(Stop())
    assert len(told) == (1 if words else 0) and all(words in x for x in told)      # once, not in each round


# ---------- private data ----------

def test_only_searches_leave_the_machine(client, net, monkeypatch):
    """Stars, remarks, ideas and the name of the reader are in no request to the outside.

    @relation(R-QUA-5, scope=function)
    """
    from newsroom import sources
    fill(client, net)
    sent = []
    monkeypatch.setattr("time.sleep", lambda s: None)

    class Opener:
        def open(self, r, timeout=0):
            sent.append(r.full_url + json.dumps(dict(r.header_items())) + str(r.data))
            if "arxiv.org" in r.full_url:
                return io.BytesIO(ARXIV.encode())
            raise OSError("no internet in tests")
    monkeypatch.setattr(web_get, "check_public", lambda u: None)
    monkeypatch.setattr(web_get.urllib.request, "build_opener", lambda *a: Opener())
    monkeypatch.setattr(fetch, "adapters", sources.adapters)
    fetch.fetch_all()
    client.post(V + "/figures", params={"key": "url:hamel.dev/1"}, json={})
    assert len(sent) > 20
    everything = "\n".join(sent).lower()
    for private in ("private", "remark", "idea", settings.READER.lower(), "star", "cookie", "authorization", "referer"):
        assert not re.search(r"\b" + re.escape(private) + r"\b", everything), private
    assert "sailing" in everything      # words of own interests are searched for, that is their purpose (R-INT-4)
    code = {f.name for f in (HERE.parent / "backend" / "newsroom").rglob("*.py") if re.search(r"urlopen|build_opener|requests\.|httpx|imaplib|import anthropic|from anthropic", f.read_text())}
    assert code == {"web_get.py", "fetch.py", "anthropic_api.py", "openai_compatible.py", "inbox.py"}, code      # every place that can send something
