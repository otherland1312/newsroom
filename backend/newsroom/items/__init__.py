"""The kinds of items and what a reader can do with them, as files (R-ARC-9). kinds/ has one file for each kind, actions/ one for each action. README.md in this folder explains both.

@relation(R-ARC-9, R-CORE-9, scope=file)
"""
import functools
import re
import tomllib
from pathlib import Path

HERE = Path(__file__).parent
FIELDS = {"url", "full", "pdf", "discussion", "comments", "title", "author", "arxiv", "model"}      # what a text in an action may name, as {url}
KIND = {"name": str, "poster": bool, "chat": bool, "tile": list, "actions": list, "questions": list}
COMMON = {"label": str, "label_on": str, "key": str, "hint": str, "do": str, "needs": list, "missing": str, "main": bool, "behind": bool}
DO = {"link": {"url": str, "done": bool}, "copy": {"text": str, "said": str}, "mark": {"mark": str}, "collect": {"item": str, "site": str, "said": str}, "ask": {"question": str}, "room": {}}
MAY_MISS = {"done", "said"}
TAKEN = set("jkdaptrumv/?0123456789")      # keys of the page itself


class Wrong(Exception):
    """With the file and what is wrong in it."""


def _read(folder):
    out = {}
    for f in sorted((HERE / folder).glob("*.toml")):
        try:
            out[f.stem] = tomllib.loads(f.read_text())
        except tomllib.TOMLDecodeError as ex:
            raise Wrong(f"{folder}/{f.name}: {ex}") from None
    return out


def _check(where, d, form, must):
    for k, v in d.items():
        if k not in form:
            raise Wrong(f"{where}: “{k}” is not known. Possible: {', '.join(sorted(form))}")
        if type(v) is not form[k] or form[k] is list and not all(isinstance(x, str) for x in v):
            raise Wrong(f"{where}: “{k}” has the wrong form")
    if lost := sorted(must - set(d)):
        raise Wrong(f"{where}: {', '.join(lost)} is missing")


@functools.cache
def all_():
    """{"kinds": {id: ...}, "actions": {id: ...}}, complete and checked."""
    actions, raw, kinds, keys = _read("actions"), _read("kinds"), {}, {}
    for a, d in actions.items():
        where = f"actions/{a}.toml"
        if d.get("do") not in DO:
            raise Wrong(f"{where}: “do” must be one of {', '.join(DO)}")
        form = DO[d["do"]]
        _check(where, d, COMMON | form, {"label"} | set(form) - MAY_MISS)
        if d.get("mark", "star") not in ("star", "done", "hidden", "more"):
            raise Wrong(f"{where}: “mark” must be star, done, hidden or more")
        named = {x for v in d.values() if isinstance(v, str) for x in re.findall(r"\{(\w+)\}", v)} | set(d.get("needs", []))
        if bad := sorted(named - FIELDS):
            raise Wrong(f"{where}: no field {', '.join(bad)}. Possible: {', '.join(sorted(FIELDS))}")
        if not re.fullmatch(r"https://.+|\{(url|full|pdf|discussion)\}", d.get("url", "https://x")) or not d.get("site", "https://").startswith("https://"):
            raise Wrong(f"{where}: an address begins with https:// or is one of the addresses of the item")
        if (k := d.get("key")) and (len(k) != 1 or k in TAKEN or keys.setdefault(k, a) != a):
            raise Wrong(f"{where}: the key “{k}” is used already")
        d["needs"] = sorted(named)
    for k in raw:
        d, seen = {}, [k]
        while "like" in raw[seen[-1]]:
            seen.append(raw[seen[-1]]["like"])
            if seen[-1] not in raw or seen.count(seen[-1]) > 1:
                raise Wrong(f"kinds/{k}.toml: like = “{seen[-1]}” leads nowhere")
        for s in reversed(seen):
            d |= {x: v for x, v in raw[s].items() if x != "like"}
        _check(f"kinds/{k}.toml", d, KIND, set(KIND))
        if lost := [a for a in d["tile"] + d["actions"] if a not in actions]:
            raise Wrong(f"kinds/{k}.toml: there is no action “{lost[0]}”")
        kinds[k] = d
    if [a for a, d in actions.items() if d["do"] == "collect"][1:]:
        raise Wrong("actions: only one action can collect, because the page Saved has room for one")
    return {"kinds": kinds, "actions": actions}


def kind(k):
    """Of a kind without a file: like an article, with its own name."""
    kinds = all_()["kinds"]
    return kinds.get(k) or {**kinds["article"], "name": k.capitalize()}
