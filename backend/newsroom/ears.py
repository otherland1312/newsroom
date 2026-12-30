"""Speak in place of typing (R-ASK-13). The speech becomes text on this server and is not stored. The model is in memory only while it is used.

@relation(R-ASK-13, scope=file)
"""
import base64
import json
import logging
import subprocess
import threading
import time
from pathlib import Path

from . import settings

log = logging.getLogger("newsroom")
WAIT, IDLE = 90, 600      # seconds: for one answer, and until the model leaves the memory
LOST, MOST, LARGE = 120, 4, 12_000_000      # recordings that still go on: seconds until a silent one is forgotten, how many, and bytes of one
SETTLE, FRESH = 12, 2.5      # seconds: when so much is new, the text that is older than FRESH stays as it is
_lock = threading.Lock()
_p = _rest = None
_going = {}      # recordings that still go on, only in memory


class Bad(Exception):
    pass


def there():
    return bool(settings.EARS) and Path(settings.EARS, "venv/bin/python").exists()


def stop():
    global _p
    if _p:
        _p.kill()
        _p.wait()
        _p.stdin.close()
        _p.stdout.close()
        _p = None


def _sleep():
    with _lock:
        stop()


def _line(p):
    """One answer of the program. It is ended when it takes too long."""
    t = threading.Timer(WAIT, p.kill)
    t.start()
    try:
        return json.loads(p.stdout.readline() or "null")
    finally:
        t.cancel()


def _ready():
    global _p, _rest
    if _rest:
        _rest.cancel()
    if not _p or _p.poll() is not None:
        stop()
        _p = subprocess.Popen([f"{settings.EARS}/venv/bin/python", "-I", str(Path(__file__).with_name("ears_worker.py")), f"{settings.EARS}/model", *([f"{settings.EARS}/fast"] if Path(settings.EARS, "fast").exists() else [])],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, env={"PATH": "/usr/bin:/bin", "HOME": "/tmp", "HF_HUB_OFFLINE": "1"}, cwd="/")
        if _line(_p) is None:
            stop()
            raise Bad("The speech program does not start. The log on the server says more.")
    _rest = threading.Timer(IDLE, _sleep)
    _rest.daemon = True
    _rest.start()


def wake():
    with _lock:
        _ready()


def _ask(q):
    with _lock:
        _ready()
        try:
            _p.stdin.write(json.dumps(q).encode() + b"\n")
            _p.stdin.flush()
            r = _line(_p)
        except BrokenPipeError:
            r = None
        if r is None:
            stop()
            raise Bad("The speech program stopped. Please try again.")
    if r.get("error"):
        raise Bad(r["error"])
    return r


def hear(audio, words="", languages=()):
    """audio: base64 of a recording in any usual format. words: names that may be in it."""
    return _ask({"audio": audio, "words": words, "languages": list(languages)})["text"]


def listen(rid, at, piece, end, words="", languages=()):
    """The next piece of a recording that goes on. Gives how many bytes are here, and the text so far. When at is another place, a piece was lost: the page sends again from there."""
    now = time.monotonic()
    for k in [k for k, r in list(_going.items()) if now - r["seen"] > LOST]:
        _going.pop(k, None)
    if rid not in _going and len(_going) >= MOST:
        raise Bad("Too many recordings at the same time.")
    r = _going.setdefault(rid, {"sound": b"", "settled": "", "since": 0.0, "language": "", "seen": now})
    r["seen"] = now
    if at != len(r["sound"]):
        return {"have": len(r["sound"]), "text": None}
    r["sound"] += piece
    if len(r["sound"]) > LARGE:
        _going.pop(rid, None)
        raise Bad("This is too long. Five minutes at a time.")
    q = {"audio": base64.b64encode(r["sound"]).decode(), "words": words, "languages": list(languages)}
    if end:      # once more as a whole, with more care
        _going.pop(rid, None)
        return {"have": at + len(piece), "text": _ask({**q, "language": r["language"]})["text"] if r["sound"] else ""}
    a = _ask({**q, "glance": True, "since": r["since"], "language": r["language"]})
    r["language"] = a["language"]
    text = " ".join(x for x in [r["settled"], *(t for _, t in a["parts"])] if x)
    if a["seconds"] - r["since"] > SETTLE:
        old = [p for p in a["parts"][:-1] if p[0] < a["seconds"] - FRESH]
        if old:
            r["settled"] = " ".join(x for x in [r["settled"], *(t for _, t in old)] if x)
            r["since"] = old[-1][0]
    return {"have": at + len(piece), "text": text}


def forget(rid):
    _going.pop(rid, None)
