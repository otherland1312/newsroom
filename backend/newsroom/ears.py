"""Speak in place of typing (R-ASK-13). The speech becomes text on this server and is not stored. The model is in memory only while it is used.

@relation(R-ASK-13, scope=file)
"""
import base64
import difflib
import json
import logging
import subprocess
import threading
import time
from pathlib import Path

from . import settings

log = logging.getLogger("newsroom")
WAIT, IDLE = 90, 1800      # seconds: for one answer, and until the model leaves the memory
LOST, MOST, LARGE = 120, 4, 12_000_000      # recordings that still go on: seconds until a silent one is forgotten, how many, and bytes of one
SETTLE, LONG = 6, 12      # seconds: after so much new speech a finished sentence is not read again, and at the latest after LONG any words
FRESH, TAIL = 2, .3       # seconds: younger words may still change at once, and the last one is mostly only half a word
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
        _p = subprocess.Popen([f"{settings.EARS}/venv/bin/python", "-I", str(Path(__file__).with_name("ears_worker.py")), f"{settings.EARS}/model"],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, env={"PATH": "/usr/bin:/bin", "HOME": "/tmp"}, cwd="/")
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


def text_of(words):
    return " ".join(w for w, _ in words)


def _new():
    return {"sound": b"", "settled": [], "since": 0.0, "shown": [], "before": [], "seen": time.monotonic()}


def _text(r):
    return " ".join(w for w, _ in r["settled"] + r["shown"])


def hear(audio):
    """audio: base64 of a whole recording in any usual format."""
    r = {**_new(), "sound": base64.b64decode(audio)}
    _on(r, True)
    return _text(r)


def calm(shown, new, before, now):
    """What the reader sees next. A word that stands there for some time changes only when two readings in a row say so, or else the text would jump to and fro."""
    a, b, c = [w for w, _ in shown], [w for w, _ in new], "\n".join(["", *(w for w, _ in before), ""])
    out = []
    for what, i, j, k, m in difflib.SequenceMatcher(None, a, b, False).get_opcodes():
        keep = what != "equal" and i < j and shown[i][1] < now - FRESH and "\n".join(["", *b[k:m], ""]) not in c
        out += shown[i:j] if keep else new[k:m]
    return out


def _place(words, since, now):
    """Where the words so far are finished: after the last sentence, or when nobody ends one, in the longest pause."""
    old = [k for k in range(1, len(words)) if words[k][1] < now - FRESH]
    ends = [k for k in old if words[k - 1][0][-1] in ".!?" and words[k][0][:1].isupper()]
    if ends and now - since > SETTLE:
        return ends[-1]
    return max(old, key=lambda k: words[k][1] - words[k - 1][1], default=0) if now - since > LONG else 0


def _on(r, end):
    """Reads what is new, at most LONG seconds and a little more at once."""
    audio = base64.b64encode(r["sound"]).decode()
    while True:
        a = _ask({"audio": audio, "since": r["since"], "until": r["since"] + LONG + 2})
        words, now, last = a["words"], a["until"], a["until"] >= a["seconds"]
        new = words if end or not last else [w for w in words if w[1] < now - TAIL]
        r["shown"], r["before"] = new if end or not last else calm(r["shown"], new, r["before"], now), new
        k = _place(r["shown"], r["since"], now)
        if last and (end or not k):
            return
        r["settled"] += r["shown"][:k] if k else r["shown"]
        r["since"] = max(r["since"], r["shown"][k][1] - .15) if k else now
        r["shown"], r["before"] = (r["shown"][k:], [w for w in new if w[1] >= r["shown"][k][1]]) if k else ([], [])
        if last:
            return


def listen(rid, at, piece, end):
    """The next piece of a recording that goes on. Gives how many bytes are here, and the text so far. When at is another place, a piece was lost: the page sends again from there."""
    now = time.monotonic()
    for k in [k for k, r in list(_going.items()) if now - r["seen"] > LOST]:
        _going.pop(k, None)
    if rid not in _going and len(_going) >= MOST:
        raise Bad("Too many recordings at the same time.")
    r = _going.setdefault(rid, _new())
    r["seen"] = now
    if at != len(r["sound"]):
        return {"have": len(r["sound"]), "text": None}
    r["sound"] += piece
    if end or len(r["sound"]) > LARGE:
        _going.pop(rid, None)
    if len(r["sound"]) > LARGE:
        raise Bad("This is too long. Five minutes at a time.")
    if r["sound"]:
        _on(r, end)
    return {"have": at + len(piece), "text": _text(r)}


def forget(rid):
    _going.pop(rid, None)
