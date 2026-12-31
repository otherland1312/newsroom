"""Speak in place of typing (R-ASK-13), against a simulated speech program."""
import base64
from pathlib import Path

import pytest
from newsroom import ears, settings
from test_ask import POST, claude   # noqa: F401
from test_background import V


@pytest.fixture()
def speech(monkeypatch):
    monkeypatch.setattr(settings, "EARS", str(Path(__file__).with_name("fake_ears")))
    monkeypatch.setenv("NEWSROOM_PRIVATE", "x")
    yield
    ears.stop()


def listen(client, audio, **k):
    return client.post(V + "/listen", json={"audio": base64.b64encode(audio).decode(), **k})


def test_speech_becomes_text(client, claude, speech):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    assert client.get(V + "/ask", params={"key": POST}).json()["ears"]
    assert listen(client, b"").json() == {"text": ""}
    assert "NEWSROOM_PRIVATE" not in listen(client, b"env", key=POST, languages=["de-DE", "en"]).json()["text"]      # what older pages send is still taken
    r = listen(client, b"bad")
    assert r.status_code == 422 and "cannot be read" in r.json()["detail"]
    assert listen(client, b"crash").status_code == 422 and listen(client, b"x" * 1000).json()["text"] == "word0"      # it starts again
    assert client.post(V + "/listen", json={"audio": "<x>"}).status_code == 422
    text = listen(client, b"x" * 90_000).json()["text"].split()
    assert [int("".join(c for c in w if c.isdigit())) for w in text] == list(range(90))      # a long recording is read in parts, each word once


def test_words_while_speaking(client, claude, speech):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    def piece(at, n, **k):
        return client.post(V + "/listen", json={"id": "a1", "at": at, "audio": base64.b64encode(b"x" * n).decode(), **k}).json()
    assert piece(0, 2000) == {"have": 2000, "text": "word0 word1"}
    assert piece(2000, 1000)["text"] == "word0 word1 word2"
    assert piece(9000, 10) == {"have": 3000, "text": None}      # a piece was lost: again from 3000
    text = piece(3000, 6000)["text"]
    assert text.endswith("word3 word4. Word5 word6 word7 word8") and ears._going["a1"]["since"] == 4.85      # the finished sentence is not read again
    assert piece(9000, 1000)["text"] == text + " word9."
    end = piece(10000, 0, end=True)
    assert end["text"] == text + " word9." and not ears._going      # the end does not write it again, and nothing is kept
    piece(0, 1000)
    assert client.post(V + "/listen", json={"audio": "", "id": "a1", "drop": True}).status_code == 200 and not ears._going


def test_old_words_do_not_jump():
    """@relation(R-ASK-13, scope=function)"""
    def words(t):
        return [[w, n] for n, w in enumerate(t.split())]
    shown, other = words("we meet at eight in the old town"), words("we meat at eight in the cold town hall")
    once = ears.calm(shown, other, shown, 8)
    assert [w for w, _ in once] == "we meet at eight in the cold town hall".split()      # the young word at once, the old one not yet
    assert [w for w, _ in ears.calm(once, other, other, 8.5)] == "we meat at eight in the cold town hall".split()


def test_faults_of_the_microphone_are_in_the_log(client, claude, speech, caplog):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    assert client.post(V + "/listen", json={"audio": "", "fault": "NotAllowedError"}).status_code == 200 and "NotAllowedError" in caplog.text
    assert client.post(V + "/listen", json={"audio": "", "fault": "x\ny"}).status_code == 422


def test_without_the_program(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    monkeypatch.setattr(settings, "EARS", "")
    assert not client.get(V + "/ask", params={"key": POST}).json()["ears"] and listen(client, b"x").status_code == 503
