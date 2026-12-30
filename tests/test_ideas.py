"""Ideas for projects (R-IDEA), and the command that gets them."""
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest
import uvicorn
from fake_claude import seen
from newsroom import api
from test_ask import POST, claude, say  # noqa: F401
from test_background import V

TOOL = Path(__file__).parents[1] / "skill" / "ideas" / "ideas.py"


def test_life_of_an_idea(client, claude):   # noqa: F811
    """@relation(R-IDEA-2, scope=function)"""
    i = client.post(V + "/ideas", json={"title": " A checker ", "body": "## Idea\nx", "key": "url:hamel.dev/1"}).json()
    assert (i["title"], i["state"], i["goes_to"], i["from_title"], i["from_url"]) == ("A checker", "draft", "later", "Post", "https://hamel.dev/1")
    one = f"{V}/ideas/{i['id']}"
    assert client.patch(one, json={"state": "approved"}).status_code == 422
    assert client.patch(one, json={"state": "approved", "goes_to": "new"}).json()["state"] == "approved"
    for bad in ({}, {"state": "started"}, {"id": 5}, {"title": " "}):
        assert client.patch(one, json=bad).status_code == 422
    assert client.patch(V + "/ideas/999", json={"note": "x"}).status_code == 404
    client.patch(one, json={"state": "running", "note": "Started", "link": "~/ways/x"})
    assert client.get(V + "/ideas").json()[0]["note"] == "Started"
    client.delete(one)
    assert client.get(V + "/ideas").json() == []


def test_claude_knows_the_ideas_and_saves_nothing(client, claude):   # noqa: F811
    """@relation(R-IDEA-1, scope=function)"""
    client.post(V + "/ideas", json={"title": "Paper reader"})
    code, ev = say(client, POST, "make an idea")
    assert code == 200 and ev[-1]["event"] == "done"
    system = str(seen[-1]["system"])
    assert "<idea title=" in system and "- Paper reader (draft)" in system
    assert len(client.get(V + "/ideas").json()) == 1


@pytest.fixture()
def tool(client, tmp_path, monkeypatch):
    monkeypatch.setattr(api.settings, "DEV", True, raising=False)
    s = uvicorn.Server(uvicorn.Config(api.app, port=0, log_level="error", lifespan="off"))
    t = threading.Thread(target=s.run, daemon=True)
    t.start()
    while not s.started:
        time.sleep(0.02)
    port = s.servers[0].sockets[0].getsockname()[1]

    def run(*a, url=f"http://localhost:{port}", **k):
        return subprocess.run([sys.executable, "-I", TOOL, *a], capture_output=True, text=True, env={"HOME": str(tmp_path), "NEWSROOM_URL": url}, timeout=20, **k)
    yield run
    s.should_exit = True
    t.join(5)


def test_command(client, tool, tmp_path):
    """@relation(R-IDEA-3, R-IDEA-4, scope=function)"""
    folder = tmp_path / "ways" / "ideas"
    assert "No open ideas" in tool("list").stdout
    assert "draft" in tool("add", "First: a thing", "-", input="## Idea\nIt: works\n---\nmore").stdout
    n = str(client.get(V + "/ideas").json()[0]["id"])
    assert "Only an approved idea" in tool("report", n, "--state", "running").stderr
    client.patch(f"{V}/ideas/{n}", json={"state": "approved", "goes_to": "existing", "target": "reader", "title": "Second name"})
    out = tool("list").stdout
    assert "APPROVED" in out and "Second name  [existing project: reader]" in out
    assert [f.name for f in folder.iterdir()] == [f"{int(n):03d}-second-name.md"]
    assert "is running" in tool("report", n, "--state", "running", "--note", "Step 1").stdout
    off = tool("show", n, url="http://localhost:9").stdout      # without the newsroom: from the copy
    assert "does not answer" in off and "It: works\n---\nmore" in off and "running" in off
    assert "refused: 422" in tool("add", " ", "-", input="x").stderr
    assert "no idea 99" in tool("show", "99").stderr
