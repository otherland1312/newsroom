"""Any model behind a "chat completions" interface: a local one with Ollama, LM Studio, llama.cpp or vLLM, or a service such as OpenAI, Mistral or OpenRouter.

It has no search on the web and gives no quotes with a page. Documents go in as text.

@relation(R-ASK-7, R-ASK-14, scope=file)
"""
import base64
import json
import logging
import re
import time
import urllib.error
import urllib.request

from .. import settings
from . import End, Failed, Message, Part, Text, key

NAME, PLAN, SEARCH = settings.AI_MODEL, False, False
STOP = {"length": "max_tokens", "content_filter": "refusal"}
LETTERS = 3          # in one token, counted low, so that the text fits
log = logging.getLogger("newsroom")


def found_by(key):
    return False     # an address is needed, so it has to be set


def ready(key):
    return bool(settings.AI_URL)


def paid():
    return bool(settings.AI_PRICE)


def words(d):
    """A document as text. A PDF is read here, so the model needs no eyes for it."""
    from .. import reading
    s = d["source"]
    text = reading.pdf_text(base64.b64decode(s["data"])) if s["type"] == "base64" else s["data"]
    return d.get("title", ""), d.get("context", ""), text


def messages(system, talk):
    """The talk in the other form. Long documents are cut, so that all of them get a fair part of what the model can take."""
    out, docs, rest = [{"role": "system", "content": system}], [], len(system)
    for m in talk:
        parts = []
        for b in [{"type": "text", "text": m["content"]}] if isinstance(m["content"], str) else m["content"]:
            if b["type"] == "document":
                docs.append(words(b))
                parts.append({"type": "text", "text": len(docs) - 1})      # filled in below, when the room is known
            elif b["type"] == "image":
                parts.append({"type": "image_url", "image_url": {"url": f"data:{b['source']['media_type']};base64,{b['source']['data']}"}} if settings.AI_IMAGES else {"type": "text", "text": "[A picture that you cannot see. Say so when it matters.]"})
            else:
                parts.append({"type": "text", "text": b["text"]})
                rest += len(b["text"])
        out.append({"role": m["role"], "content": parts})
    room, share = max(4000, (settings.AI_CONTEXT - 8000) * LETTERS - rest), {}
    for left, n in enumerate(sorted(range(len(docs)), key=lambda n: len(docs[n][2]))):      # short ones first: what they do not need goes to the long ones
        share[n] = room // (len(docs) - left)
        room -= min(share[n], len(docs[n][2]))
    for m in out[1:]:
        for p in m["content"]:
            if isinstance(p.get("text"), int):
                n = p["text"]
                title, note, text = docs[n]
                cut = " It is only the first part, the text was too long." if len(text) > share[n] else ""
                p["text"] = f'<document number="{n + 1}">\nTitle: {title}\n{(note + cut).strip()}\n\n{text[:share[n]]}\n</document>'
        if all(p["type"] == "text" for p in m["content"]):      # some services take only plain text
            m["content"] = "\n\n".join(p["text"] for p in m["content"])
    return out


def answers(system, talk, wait):
    body = {"model": settings.AI_MODEL, "messages": messages(system, talk), "stream": True, "stream_options": {"include_usage": True}}
    secret = key()
    if secret.startswith("sk-ant-") and "anthropic.com" not in settings.AI_URL:
        secret = ""      # the key of Claude never goes to another service
    q = urllib.request.Request(settings.AI_URL.rstrip("/") + "/chat/completions", json.dumps(body).encode(), {"content-type": "application/json", **({"authorization": "Bearer " + secret} if secret else {})})
    until = time.monotonic() + wait
    with urllib.request.urlopen(q, timeout=wait) as r:
        for line in r:
            if time.monotonic() > until:
                raise TimeoutError
            if line.startswith(b"data:") and (d := line[5:].strip()) and d != b"[DONE]":
                yield json.loads(d)


def stream(system, talk, search, effort, most, wait):
    model, stop, use, begun, thought = settings.AI_MODEL, "", {}, "", False
    yield Message()
    yield Part()
    try:
        for d in answers(system, talk, wait):
            if d.get("error"):
                raise ValueError(str(d["error"])[:300])
            model, use = d.get("model") or model, d.get("usage") or use
            for c in d.get("choices") or []:
                stop = c.get("finish_reason") or stop
                t = (c.get("delta") or {}).get("content") or ""
                if not thought:      # some local models write their thoughts into the answer first
                    begun += t
                    if "<think>".startswith(begun.lstrip()[:7]) and "</think>" not in begun:
                        continue
                    t, thought = begun.split("</think>", 1)[-1].lstrip() if begun.lstrip().startswith("<think>") else begun, True
                if t:
                    yield Text(t)
    except urllib.error.HTTPError as ex:
        text = ex.read(2000).decode("utf-8", "replace")
        log.warning("model: %s %s", ex.code, text[:300])
        raise Failed({401: "The model does not accept the key. Enter it again on the server.", 403: "This key is not allowed to use the model.", 404: f"The model “{settings.AI_MODEL}” or the address was not found.",
                      429: "The model is busy or your limit there is reached. Try again in a minute."}.get(ex.code, "The text is too long for the model." if ex.code in (400, 413) and re.search("context|too long|too large", text) else "The computer of the model has not enough free memory." if "out of memory" in text else f"The model answered with an error ({ex.code}).")) from ex
    except TimeoutError as ex:
        raise Failed("The model took too long.") from ex
    except OSError as ex:
        log.warning("model: %s", ex)
        raise Failed("The model is not reachable from the server.") from ex
    except ValueError as ex:
        log.warning("model: %s", ex)
        raise Failed("The answer of the model could not be read.") from ex
    if not thought and begun and not begun.lstrip().startswith("<think>"):
        yield Text(begun)
    i, o = settings.AI_PRICE or (0, 0)
    r, wr = use.get("prompt_tokens") or 0, use.get("completion_tokens") or 0
    yield End(model, STOP.get(stop, ""), (r * i + wr * o) / 1e6, r, wr, (r * i + wr * o) / 1e6)
