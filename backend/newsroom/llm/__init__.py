"""The language model behind the newsroom, as an exchangeable part (R-ASK-14). README.md in this folder shows how to add one.

Each file here connects one kind of service. The rest of the newsroom asks only through ask() and gets the same small events from all of them.

@relation(R-ASK-7, R-ASK-14, scope=file)
"""
import importlib
import pkgutil
from dataclasses import dataclass, field

from .. import settings


@dataclass
class Message:
    """A new message begins. Before the last one, a model can say what it is going to search."""


@dataclass
class Part:
    """A new piece of text begins. Quotes belong to the piece before them."""


@dataclass
class Text:
    text: str


@dataclass
class Quote:
    """What a statement rests on: text, page, source (number of the document), and for the web url and title."""
    quote: dict = field(default_factory=dict)


@dataclass
class Search:
    """The model searches the web. The words follow when they are known."""
    words: str = ""


@dataclass
class End:
    """Always the last one. stop: '', 'refusal' or 'max_tokens'."""
    model: str
    stop: str
    dollars: float
    read: int = 0           # tokens
    written: int = 0
    worth: float = 0        # what it would cost with a key, also when a plan pays it


class Failed(Exception):
    """With a text for the reader."""


def key():
    try:
        return settings.AI_SECRET.read_text().strip()
    except OSError:
        return ""


def services():
    return {m.name: importlib.import_module(f"{__name__}.{m.name}") for m in pkgutil.iter_modules(__path__) if not m.name.startswith("_")}


def service():
    """The one that is set, or the one that the key belongs to. None: nothing is connected."""
    all_ = services()
    if settings.AI_SERVICE:
        s = all_.get(settings.AI_SERVICE)
        return s if s and s.ready(key()) else None
    return next((s for s in sorted(all_.values(), key=lambda s: getattr(s, "LAST", False)) if s.found_by(key())), None)


def about():
    """What the page and the rest of the newsroom may know."""
    s = service()
    return {"connected": bool(s), "name": settings.AI_NAME or (s.NAME if s else "Claude"), "plan": bool(s and s.PLAN), "search": bool(s and s.SEARCH), "used": s.used() if s and s.PLAN else None,
            "paid": bool(s and s.paid()), "model": settings.AI_MODEL}


def name():
    return about()["name"]


def ask(system, talk, search=False, effort="medium", most=None, wait=400):
    """talk: the messages, in the form of the Messages interface of Anthropic: text, image and document blocks. most: tokens of the answer, None: as many as usual. Gives the events above, or raises Failed."""
    s = service()
    if not s:
        raise Failed("No model is connected yet.")
    yield from s.stream(system, talk, search=search and s.SEARCH, effort=effort, most=most, wait=wait)
