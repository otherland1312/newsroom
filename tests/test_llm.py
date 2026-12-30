"""The model is an exchangeable part (R-ASK-14)."""
import json
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from newsroom import llm, settings
from test_ask import POST, claude, say  # noqa: F401
from test_background import V

BACKEND = Path(llm.__file__).parent


@pytest.fixture()
def other(monkeypatch, tmp_path):
    """A simulated service with the "chat completions" interface."""
    seen, answer = [], {"chunks": ["It is ", "short."], "stop": "stop", "status": 200}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            seen.append({"path": self.path, "key": self.headers.get("authorization"), **json.loads(self.rfile.read(int(self.headers["content-length"])))})
            self.send_response(answer["status"])
            self.end_headers()
            if answer["status"] != 200:
                return self.wfile.write(answer.get("text", "no").encode())
            for t in answer["chunks"]:
                self.wfile.write(b"data: " + json.dumps({"model": "tiny-1", "choices": [{"delta": {"content": t}, "finish_reason": None}]}).encode() + b"\n\n")
            for d in ({"choices": [{"delta": {}, "finish_reason": answer["stop"]}]}, {"choices": [], "usage": {"prompt_tokens": 1_000_000, "completion_tokens": 100_000}}):
                self.wfile.write(b": still here\n\ndata: " + json.dumps(d).encode() + b"\n\n")
            self.wfile.write(b"data: [DONE]\n\n")
    s = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    for k, v in {"AI_SERVICE": "openai_compatible", "AI_URL": f"http://127.0.0.1:{s.server_port}/v1/", "AI_MODEL": "tiny", "AI_NAME": "Tiny", "AI_SECRET": tmp_path / "key", "AI_PRICE": (), "AI_IMAGES": False}.items():
        monkeypatch.setattr(settings, k, v)
    yield seen, answer
    s.shutdown()


def text(events):
    return "".join(e.text for e in events if isinstance(e, llm.Text))


def test_another_model_answers_about_an_item(client, claude, other):   # noqa: F811   R-ASK-14
    seen, _ = other
    settings.AI_SECRET.write_text("")
    _, events = say(client, POST, "What is it?")
    assert events[-1]["event"] == "done" and "".join(e["text"] for e in events if e["event"] == "text") == "It is short."
    m = seen[0]["messages"]
    assert seen[0]["path"] == "/v1/chat/completions" and seen[0]["key"] is None and seen[0]["model"] == "tiny" and [x["role"] for x in m] == ["system", "user"]
    assert "<document number=\"1\">" in m[1]["content"] and m[1]["content"].rstrip().endswith("What is it?") and "You cannot search the web" in m[0]["content"]
    d = client.get(V + "/ask", params={"key": POST}).json()
    assert (d["name"], d["plan"], d["paid"], d["search"]) == ("Tiny", False, False, False) and d["messages"][1]["model"] == "tiny-1"
    assert client.get(V + "/newsroom").json()["ai"] == "Tiny"


def test_key_goes_only_to_its_own_service(other):
    """@relation(R-ASK-14, R-ASK-7, scope=function)"""
    seen, _ = other
    settings.AI_SECRET.write_text("sk-ant-api03-secret")
    list(llm.ask("s", [{"role": "user", "content": "x"}]))
    settings.AI_SECRET.write_text("other-key")
    list(llm.ask("s", [{"role": "user", "content": "x"}]))
    assert [s["key"] for s in seen] == [None, "Bearer other-key"]


def test_long_documents_and_pictures_are_made_to_fit(other, monkeypatch):
    """@relation(R-ASK-14, scope=function)"""
    seen, _ = other
    monkeypatch.setattr(settings, "AI_CONTEXT", 12_000)
    doc = lambda t, n: {"type": "document", "title": t, "source": {"type": "text", "data": t[0] * n}}
    picture = {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"}}
    talk = [{"role": "user", "content": [doc("a", 100), doc("b", 90_000), picture, {"type": "text", "text": "Q"}]}]
    list(llm.ask("s", talk))
    t = seen[0]["messages"][1]["content"]
    assert "a" * 100 in t and 11_000 < t.count("b") < 12_100 and "only the first part" in t and "cannot see" in t and t.endswith("Q")
    monkeypatch.setattr(settings, "AI_IMAGES", True)
    list(llm.ask("s", talk))
    assert {"type": "image_url", "image_url": {"url": "data:image/png;base64,QUJD"}} in seen[1]["messages"][1]["content"]


def test_thoughts_costs_and_ends(other, monkeypatch):
    """@relation(R-ASK-14, scope=function)"""
    _, answer = other
    ask = lambda: list(llm.ask("s", [{"role": "user", "content": "x"}]))
    answer["chunks"] = ["<thi", "nk>secret ", "plan</th", "ink>\n\nHello", " you"]
    assert text(ask()) == "Hello you"
    answer |= {"chunks": ["<b"], "stop": "length"}
    monkeypatch.setattr(settings, "AI_PRICE", (2.0, 10.0))
    e = ask()
    assert text(e) == "<b" and e[-1] == llm.End("tiny-1", "max_tokens", 3.0, e[-1].read, e[-1].written, 3.0) and e[-1].read > 0 and llm.about()["paid"]


@pytest.mark.parametrize("status,text,said", [(401, "", "does not accept the key"), (404, "", "was not found"), (429, "", "busy"), (400, "", "error (400)"), (400, "maximum context length", "too long"),
                                              (500, "cudaMalloc failed: out of memory, failed to initialize the context", "not enough free memory")])
def test_errors_are_plain(other, status, text, said):
    """@relation(R-ASK-14, scope=function)"""
    other[1].update(status=status, text=text)
    with pytest.raises(llm.Failed, match=re.escape(said)):
        list(llm.ask("s", [{"role": "user", "content": "x"}]))


def test_not_reachable(other, monkeypatch):
    """@relation(R-ASK-14, scope=function)"""
    monkeypatch.setattr(settings, "AI_URL", "http://127.0.0.1:9/v1")
    with pytest.raises(llm.Failed, match="not reachable"):
        list(llm.ask("s", [{"role": "user", "content": "x"}]))


def test_a_new_service_is_one_file(monkeypatch, tmp_path):
    """The example in the guide works as it stands there.

    @relation(R-ASK-14, scope=function)
    """
    f = BACKEND / "zz_echo.py"
    monkeypatch.setattr(settings, "AI_SECRET", tmp_path / "key")
    settings.AI_SECRET.write_text("echo-1")
    f.write_text(re.search(r"```python\n(.*?)```", (BACKEND / "README.md").read_text(), re.S)[1])
    try:
        assert llm.name() == "Echo" and text(llm.ask("s", [{"role": "user", "content": "hello"}])) == "You said: hello"
    finally:
        f.unlink()
        sys.modules.pop("newsroom.llm.zz_echo", None)
