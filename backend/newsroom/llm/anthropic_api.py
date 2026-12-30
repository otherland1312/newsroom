"""Claude through the programming interface of Anthropic, with a key. Paid by use.

@relation(R-ASK-4, R-ASK-6, R-ASK-12, R-ASK-14, scope=file)
"""
import logging

import anthropic

from .. import settings
from . import End, Failed, key
from ._claude import small

NAME, PLAN, SEARCH = "Claude", False, True
LAST = True          # it takes every key that no other service knows
SEARCHES = 5
PRICE = {"claude-opus-5-6": (4, 20, .20), "claude-opus-5-5": (4, 20, .20), "claude-sonnet-5-6": (2, 10, .10), "claude-haiku-5-5": (.5, 2.5, .05)}   # dollars per million tokens: in, out, from cache
log = logging.getLogger("newsroom")


def found_by(key):
    return bool(key) and not key.startswith("sk-ant-oat")


ready = found_by


def paid():
    return True


def cost(model, u):
    i, o, cached = PRICE.get(model, PRICE["claude-opus-5-6"])
    return (u.input_tokens * i + (u.cache_creation_input_tokens or 0) * i * 1.25 + (u.cache_read_input_tokens or 0) * cached + u.output_tokens * o) / 1e6 + (getattr(getattr(u, "server_tool_use", None), "web_search_requests", 0) or 0) / 100


def stream(system, talk, search, effort, most, wait):
    tools = {"tools": [{"type": "web_search_20260318", "name": "web_search", "max_uses": SEARCHES, "allowed_callers": ["direct"]}]} if search else {}
    dollars = read = written = 0
    try:
        for _ in range(4):      # a long search can pause, and goes on when it is sent back
            m = yield from one_request(system, talk, tools, effort, most, wait)
            dollars += cost(m.model, m.usage)
            read += m.usage.input_tokens + (m.usage.cache_creation_input_tokens or 0) + (m.usage.cache_read_input_tokens or 0)
            written += m.usage.output_tokens
            if m.stop_reason != "pause_turn":
                break
            talk = [*talk, {"role": "assistant", "content": m.content}]
    except anthropic.APIError as ex:
        raise Failed(reason(ex)) from ex
    yield End(m.model, m.stop_reason, dollars, read, written, dollars)


def one_request(system, talk, tools, effort, most, wait):
    client = anthropic.Anthropic(api_key=key(), base_url=settings.AI_URL or None, timeout=wait)
    with client.beta.messages.stream(model=settings.AI_MODEL, max_tokens=most or 16_000, system=system, messages=talk, cache_control={"type": "ephemeral"},
                                     output_config={"effort": effort}, betas=["server-side-fallback-2026-07-01"], fallbacks="default", **tools) as s:
        yield from small(s)
        return s.get_final_message()


def reason(ex):
    if isinstance(ex, anthropic.AuthenticationError):
        return "Claude does not accept the key. Enter it again on the server."
    if isinstance(ex, anthropic.PermissionDeniedError):
        return "This key is not allowed to use the model."
    if isinstance(ex, anthropic.RateLimitError):
        return "Claude is busy or your limit there is reached. Try again in a minute."
    if isinstance(ex, anthropic.APIStatusError):
        log.warning("claude: %s %s", ex.status_code, ex.message[:300])
        return "The account at Anthropic has no credit left." if "credit balance" in ex.message else "The text is too long for the model." if "too long" in ex.message else f"Claude answered with an error ({ex.status_code})."
    return "Claude is not reachable from the server."
