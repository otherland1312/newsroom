import datetime as dt
import email.utils
import subprocess

import pytest
from newsroom import fetch, settings
from newsroom.sources import inbox

NOW = email.utils.format_datetime(dt.datetime.now(dt.UTC))
V = "/api/v1"
POST = '''<html><head><style>x{}</style></head><body><a href="https://substack.com/app-link/post?publication_id=1&token=SECRET">Open</a>
<a href="https://open.substack.com/pub/interconnects/p/agents-now?utm_campaign=email&token=SECRET&r=abc">View in browser</a>
<img src="https://tracker.example/open/SECRET.gif"><h1>Agents now</h1><p>''' + "An agent evaluates another agent. " * 80 + "</p></body></html>"


def mail(sender, subject, body, lists=True, kind="html", mid="1"):
    return (f"From: {sender}\r\nSubject: {subject}\r\nDate: {NOW}\r\nMessage-ID: <{mid}@x>\r\n" + ("List-Unsubscribe: <https://x/u>\r\n" if lists else "")
            + f"MIME-Version: 1.0\r\nContent-Type: text/{kind}; charset=utf-8\r\n\r\n{body}").encode()


class Box:
    """A simulated mailbox that records every command."""
    def __init__(self):
        self.log = []
        self.mails = {1: mail("Nathan <news@interconnects.ai>", "Agents now", POST), 2: mail("Mum <mum@example.org>", "Christmas dinner", "private words", False, "plain", "2"),
                      3: mail("Shoes <ads@shoes.example>", "50% off", "buy", mid="3")}

    def select(self, folder, readonly=False):
        assert readonly is True
        self.log.append("select")

    def uid(self, cmd, *a):
        self.log.append(" ".join([cmd, *map(str, a)]))
        if cmd == "SEARCH":
            return "OK", [b" ".join(str(n).encode() for n in self.mails)]
        assert cmd == "FETCH" and "PEEK" in a[1]
        out = []
        for n in map(int, a[0].split(",")):
            raw = self.mails[n]
            out += [(f"{n} (UID {n} BODY[] {{1}}".encode(), raw if "BODY.PEEK[])" in a[1] else raw.split(b"\r\n\r\n")[0] + b"\r\n\r\n"), b")"]
        return "OK", out

    def logout(self):
        pass


@pytest.fixture()
def box(monkeypatch, tmp_path):
    b = Box()
    secret = tmp_path / "pw"
    secret.write_text("TOP-SECRET-PW\n")
    for k, v in {"INBOX_HOST": "mail.example", "INBOX_USER": "me", "INBOX_SECRET": secret}.items():
        monkeypatch.setattr(settings, k, v)
    monkeypatch.setattr(inbox, "connect", lambda: b)
    return b


@pytest.fixture()
def quiet(monkeypatch):
    from newsroom.sources import adapters
    monkeypatch.setattr(fetch, "adapters", lambda: dict.fromkeys(adapters(), lambda s, r: []) | {"newsletter": inbox.fetch})


def test_only_chosen_senders(client, box, quiet):
    """@relation(R-BOX-1, R-BOX-2, R-BOX-3, R-BOX-5, scope=function)"""
    fetch.fetch_all()
    s = {x["address"]: x for x in client.get(V + "/sources").json()["inbox"]["senders"]}
    assert set(s) == {"news@interconnects.ai", "ads@shoes.example"}              # never private mail
    assert s["news@interconnects.ai"]["matches"] == 1 and s["ads@shoes.example"]["matches"] == 0
    assert not [x for x in box.log if "PEEK[])" in x]                            # no text was read yet
    client.put(V + "/inbox/news@interconnects.ai", json={"decision": "follow"})
    assert [x for x in box.log if "PEEK[])" in x] == ["FETCH 1 (UID BODY.PEEK[])"]
    i, = client.get(V + "/newsroom").json()["items"]
    assert (i["kind"], i["url"], i["key"]) == ("newsletter", "https://interconnects.substack.com/p/agents-now", "url:interconnects.substack.com/p/agents-now")
    assert "An agent evaluates" in i["body"] and not i["picture"] and "SECRET" not in client.get(V + "/newsroom").text
    client.put(V + "/inbox/news@interconnects.ai", json={"decision": "ignore"})
    assert client.get(V + "/newsroom").json()["items"] == []


def test_password_stays_out(client, box, quiet, caplog):
    """@relation(R-BOX-4, scope=function)"""
    client.put(V + "/inbox/news@interconnects.ai", json={"decision": "follow"})
    fetch.fetch_all()
    dump = subprocess.run(["docker", "exec", "newsroom-test-db", "pg_dump", "-U", "newsroom", "newsroom"], capture_output=True, text=True, check=True).stdout
    assert "inbox_sender" in dump
    for text in (dump, caplog.text, client.get(V + "/sources").text, client.get("/health").text):
        assert "TOP-SECRET-PW" not in text


def test_mail_without_address_can_be_read_here(client, box, quiet):
    box.mails = {1: mail("Paper Club <club@example.org>", "LLM agents weekly", "<p>" + "Agents are here. " * 100 + "</p>")}
    fetch.fetch_all()
    client.put(V + "/inbox/club@example.org", json={"decision": "follow"})
    i, = client.get(V + "/newsroom").json()["items"]
    assert i["url"] is None and i["key"].startswith("mail:") and i["more_text"]


def test_refused_login_is_a_plain_error(monkeypatch, box):
    import imaplib
    monkeypatch.undo()

    class No:
        def __init__(self, *a, **k): pass
        def login(self, u, p): raise imaplib.IMAP4.error(f"bad {p}")
    monkeypatch.setattr(imaplib, "IMAP4_SSL", No)
    monkeypatch.setattr(settings, "INBOX_SECRET", settings.ROOT / "pyproject.toml")
    with pytest.raises(PermissionError) as e:
        inbox.connect()
    assert "[project]" not in str(e.value)
