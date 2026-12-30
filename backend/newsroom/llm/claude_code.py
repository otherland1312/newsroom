"""Ask through Claude Code, signed in with a token of the reader's Claude plan. It gets no settings and an empty folder. It can answer and, when allowed, search the web, nothing else.

@relation(R-ASK-6, R-ASK-7, R-ASK-12, R-ASK-14, scope=file)
"""
import json
import logging
import os
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from types import SimpleNamespace

from .. import settings
from . import End, Failed, key
from ._claude import small

NAME, PLAN, SEARCH = "Claude", True, True

log = logging.getLogger("newsroom")
_used = {}          # what Claude Code last said about the limits of the plan


def found_by(key):
    return key.startswith("sk-ant-oat")


ready = found_by


def paid():
    return False


def used():
    """The share of the plan that is used, for example {"percent": 94, "window": "week"}."""
    return _used if _used.get("until", 0) > time.time() else None


def program():
    if settings.AI_CLI:
        return settings.AI_CLI
    import claude_agent_sdk
    return str(Path(claude_agent_sdk.__file__).parent / "_bundled" / "claude")


def one_message(talk):
    """Claude Code takes only messages of the reader. Earlier answers go in as text, after the documents, so that these stay in the cache."""
    lists = [m["content"] if isinstance(m["content"], list) else [{"type": "text", "text": m["content"]}] for m in talk]
    blocks = [dict(b) for b in lists[0] if b["type"] == "document"]
    texts = [c[-1]["text"] for c in lists]
    if blocks:
        blocks[-1]["cache_control"] = {"type": "ephemeral", "ttl": "1h"}
    shown = [b for c in lists for b in c[:-1] if b["type"] != "document"]      # what the reader showed, now and before
    blocks += [b for b in shown if b not in lists[-1]]
    if len(texts) > 1:
        before = "\n\n".join(("READER: " if n % 2 == 0 else "YOU: ") + t for n, t in enumerate(texts[:-1]))
        blocks.append({"type": "text", "text": f"Our conversation about this so far:\n\n{before}\n\nMy next question, answer only this one:"})
    return {"type": "user", "message": {"role": "user", "content": [*blocks, *[b for b in lists[-1][:-1] if b["type"] != "document"], {"type": "text", "text": texts[-1]}]}}


def notice(info):
    if info.get("utilization") is not None:
        _used.clear()
        _used.update(percent=round(info["utilization"] * 100), window="week" if "seven" in (info.get("rateLimitType") or "") else "5 hours", until=info.get("resetsAt") or 0)


def reason(text):
    t = text.lower()
    if any(x in t for x in ("limit reached", "hit your", "usage limit", "rate limit", "out of extra usage")):
        return "The limit of your Claude plan is reached. " + text[:160]
    if any(x in t for x in ("authentication", "oauth", "log in", "login", "401", "invalid bearer")):
        return "Claude does not accept the token. Enter a new one on the server."
    if "too long" in t:
        return "The text is too long for the model."
    return "Claude Code could not answer. The log on the server says more."


def stream(system, talk, search, effort, most, wait):
    end = []
    yield from small(events(end, system, talk, search, effort, most, wait))
    yield End(*end)


def events(end, system, talk, search, effort, most, wait):
    """search: Claude may search the web, and nothing else."""
    with tempfile.TemporaryDirectory(prefix="ask-") as home:
        env = {"HOME": home, "PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LANG": "C.UTF-8", "CLAUDE_CODE_OAUTH_TOKEN": key(), "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_AUTOUPDATER": "1", **({"CLAUDE_CODE_MAX_OUTPUT_TOKENS": str(most)} if most else {})}
        errors = tempfile.TemporaryFile()
        p = subprocess.Popen([program(), "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--model", settings.AI_MODEL, "--effort", effort,
                              "--system-prompt", system, "--tools", *(["WebSearch", "--allowedTools", "WebSearch"] if search else [""]), "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence"],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=errors, cwd=home, env=env)
        clock = threading.Timer(wait, p.kill)
        clock.start()
        try:
            try:
                p.stdin.write(json.dumps(one_message(talk)).encode() + b"\n")
                p.stdin.close()
            except BrokenPipeError:
                pass
            model, stop, result = settings.AI_MODEL, "", None
            for line in p.stdout:
                e = json.loads(line, object_hook=lambda d: SimpleNamespace(**d)) if line.startswith(b'{"type":"stream_event"') else None
                if e:
                    if e.event.type == "message_start":
                        model = e.event.message.model
                    if e.event.type == "message_delta":
                        stop = getattr(e.event.delta, "stop_reason", None) or stop
                    yield e.event
                elif line.startswith(b"{"):
                    d = json.loads(line)
                    if d.get("type") == "rate_limit_event":
                        notice(d.get("rate_limit_info") or {})
                    if d.get("type") == "result":
                        result = d
            p.wait(10)
            if not result or result.get("is_error"):
                errors.seek(0)
                text = str((result or {}).get("result") or "") or errors.read(2000).decode("utf-8", "replace")
                log.warning("claude code: exit %s: %s", p.returncode, text[:300].replace(key(), "***"))
                raise Failed(reason(text))
            log.info("claude code: %s, worth $%.2f", {k: v for k, v in (result.get("usage") or {}).items() if k.endswith("tokens")}, result.get("total_cost_usd") or 0)
            u = result.get("usage") or {}
            end += [model, stop, 0, sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")), u.get("output_tokens") or 0, result.get("total_cost_usd") or 0]
        finally:
            clock.cancel()
            p.kill()
            p.wait()
            p.stdout.close()
            errors.close()
