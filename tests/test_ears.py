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


def test_speech_becomes_text(client, claude, speech, monkeypatch):   # R-ASK-13   # noqa: F811
    assert client.get(V + "/ask", params={"key": POST}).json()["ears"]
    assert listen(client, b"").json() == {"text": ""}
    monkeypatch.setattr(settings, "LANGUAGES", ["en", "fr"])
    words, languages, env = json.loads(listen(client, b"short", key=POST, languages=["de-DE", "en"]).json()["text"])
    assert words == "Post" and languages == ["en", "fr", "de"] and "NEWSROOM_PRIVATE" not in env
    r = listen(client, b"bad")
    assert r.status_code == 422 and "cannot be read" in r.json()["detail"]
    assert listen(client, b"crash").status_code == 422 and listen(client, b"short").status_code == 200      # it starts again
    assert client.post(V + "/listen", json={"audio": "<x>"}).status_code == 422


def test_without_the_program(client, claude, monkeypatch):   # R-ASK-13   # noqa: F811
    monkeypatch.setattr(settings, "EARS", "")
    assert not client.get(V + "/ask", params={"key": POST}).json()["ears"] and listen(client, b"x").status_code == 503
