"""Speak in place of typing (R-ASK-13). The speech becomes text on this server and is not stored. The model is in memory only while it is used."""
# Requirements: R-ASK-13
import json
import logging
import subprocess
import threading
from pathlib import Path

from . import settings

log = logging.getLogger("newsroom")
WAIT, IDLE = 90, 600      # seconds: for one answer, and until the model leaves the memory
_lock = threading.Lock()
_p = _rest = None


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
        _p = subprocess.Popen([f"{settings.EARS}/venv/bin/python", "-I", str(Path(__file__).with_name("ears_worker.py")), f"{settings.EARS}/model"],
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


def hear(audio, words="", languages=()):
    """audio: base64 of a recording in any usual format. words: names that may be in it."""
    with _lock:
        _ready()
        try:
            _p.stdin.write(json.dumps({"audio": audio, "words": words, "languages": list(languages)}).encode() + b"\n")
            _p.stdin.flush()
            r = _line(_p)
        except BrokenPipeError:
            r = None
        if r is None:
            stop()
            raise Bad("The speech program stopped. Please try again.")
    if r.get("error"):
        raise Bad(r["error"])
    return r["text"]
