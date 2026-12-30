"""Speak in place of typing (R-ASK-13), against a simulated speech program."""
import base64
import json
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


def test_speech_becomes_text(client, claude, speech, monkeypatch):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    assert client.get(V + "/ask", params={"key": POST}).json()["ears"]
    assert listen(client, b"").json() == {"text": ""}
    monkeypatch.setattr(settings, "LANGUAGES", ["en", "fr"])
    words, languages, env = json.loads(listen(client, b"short", key=POST, languages=["de-DE", "en"]).json()["text"])
    assert words == "Post" and languages == ["en", "fr", "de"] and "NEWSROOM_PRIVATE" not in env
    r = listen(client, b"bad")
    assert r.status_code == 422 and "cannot be read" in r.json()["detail"]
    assert listen(client, b"crash").status_code == 422 and listen(client, b"short").status_code == 200      # it starts again
    assert client.post(V + "/listen", json={"audio": "<x>"}).status_code == 422


def test_words_while_speaking(client, claude, speech):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    def piece(at, n, **k):
        return client.post(V + "/listen", json={"id": "a1", "at": at, "audio": base64.b64encode(b"x" * n).decode(), "languages": ["en"], **k}).json()
    assert piece(0, 2000) == {"have": 2000, "text": "word0 word1"}
    assert piece(2000, 1000)["text"] == "word0 word1 word2"
    assert piece(9000, 10) == {"have": 3000, "text": None}      # a piece was lost: again from 3000
    long = piece(3000, 12000)["text"]
    assert long.endswith("word14") and ears._going["a1"]["since"] == 12 and ears._going["a1"]["settled"].endswith("word11")      # what is older stays, only the rest is read again
    assert piece(15000, 1000)["text"] == long + " word15"
    end = piece(16000, 0, end=True)
    assert end["text"].startswith("I said") and not ears._going      # once more as a whole, and nothing is kept
    piece(0, 1000)
    assert client.post(V + "/listen", json={"audio": "", "id": "a1", "drop": True}).status_code == 200 and not ears._going


def test_faults_of_the_microphone_are_in_the_log(client, claude, speech, caplog):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    assert client.post(V + "/listen", json={"audio": "", "fault": "NotAllowedError"}).status_code == 200 and "NotAllowedError" in caplog.text
    assert client.post(V + "/listen", json={"audio": "", "fault": "x\ny"}).status_code == 422


def test_without_the_program(client, claude, monkeypatch):   # noqa: F811
    """@relation(R-ASK-13, scope=function)"""
    monkeypatch.setattr(settings, "EARS", "")
    assert not client.get(V + "/ask", params={"key": POST}).json()["ears"] and listen(client, b"x").status_code == 503
