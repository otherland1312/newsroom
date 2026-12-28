#!/usr/bin/env python3
"""A simulated Claude Code: reads one message, answers with the events of the real one."""
import json
import os
import sys
from pathlib import Path


def say(**k):
    print(json.dumps(k, separators=(",", ":")), flush=True)


m = json.loads(sys.stdin.readline())["message"]["content"]
Path(os.environ["PATH"].split(":")[0], "seen-exhibit.json" if "one exhibit" in " ".join(sys.argv) else "seen.json").write_text(json.dumps({"args": sys.argv[1:], "env": dict(os.environ), "cwd": os.getcwd(), "content": m}))
q = m[-1]["text"]
say(type="system", subtype="init", tools=[])
if "bad token" in q:
    say(type="result", subtype="success", is_error=True, result="Failed to authenticate. API Error: 401 Invalid bearer token")
    sys.exit(1)
if "limit" in q:
    say(type="rate_limit_event", rate_limit_info={"utilization": 1.0, "rateLimitType": "seven_day", "resetsAt": 4e9})
    say(type="result", subtype="success", is_error=True, result="You've hit your weekly limit")
    sys.exit(1)
if "crash" in q:
    sys.exit("boom")
ev = lambda **k: say(type="stream_event", event=k)
if "research librarian" in " ".join(sys.argv):      # rooms: first the search, then the choice
    import re
    marks = re.findall(r"^\[\[([0-9a-f]{8})\]\] (.*?) \(", q, re.M)
    if "CANDIDATES" not in q:
        answer = {"searches": ["voxel worlds", "terrain noise"], "web": [{"title": "Noise maps", "url": "https://good.org/noise", "why": "clear"}, {"title": "Invented", "url": "https://good.org/gone", "why": ""}, {"title": "Shy", "url": "https://shy.org/a", "why": "a talk"}],
                  "data": [{"name": "Price", "url": "https://data.org/price.json", "why": "what a voxel costs"}, {"name": "Gone", "url": "https://data.org/gone.csv", "why": ""}, {"name": "At home", "url": "http://192.168.1.1/x"}]}
    elif "unreadable" in q:
        answer = "no json"
    else:
        part, seen_data = "Rivers" if "Add 1 or 2 new parts" in q else "Start here", "DATA that was read" in q
        answer = "\n".join(json.dumps(x) for x in (
            {"intro": "It is about worlds. <b>x</b>"},
            {"part": part, "why": "The way in.", "blocks": [{"text": "Look at the <b>noise</b> first."}, *([{"exhibit": "The price", "show": "A line over time.", "data": [1, 9]}] if seen_data else []),
                                                            *[{"source": m, "why": "Because of " + t} for m, t in marks[:3]], {"source": "00000", "why": "invented"}, {"source": marks[0][0], "why": "twice"}, "x"]},
            {"part": "Empty", "blocks": []}, {"questions": ["Why noise?"], "words": ["voxel", "terrain"], "missing": "Sound."}))
    for t in ("I will search now.", "Here it is:\n```json\n" + (answer if isinstance(answer, str) else json.dumps(answer)) + "\n```"):
        ev(type="message_start", message={"model": "claude-opus-5-6"})
        ev(type="content_block_delta", index=0, delta={"type": "text_delta", "text": t})
    say(type="result", subtype="success", is_error=False, result="")
    sys.exit()
if "one exhibit" in " ".join(sys.argv):
    ev(type="message_start", message={"model": "claude-opus-5-6"})
    ev(type="content_block_delta", index=0, delta={"type": "text_delta", "text": "<exhibit><p id='p'></p><script>const d = DATA[0].data; document.querySelector('#p').textContent = 'Now ' + d.close.at(-1)</script></exhibit>"})
    say(type="result", subtype="success", is_error=False, usage={"input_tokens": 700, "output_tokens": 300}, result="")
    sys.exit()
if "look it up" in q:
    ev(type="message_start", message={"model": "claude-opus-5-6"})
    ev(type="content_block_start", index=0, content_block={"type": "text", "text": ""})
    ev(type="content_block_delta", index=0, delta={"type": "text_delta", "text": "I will look."})
    ev(type="content_block_start", index=1, content_block={"type": "tool_use", "id": "t1", "name": "WebSearch", "input": {}})
    ev(type="content_block_delta", index=1, delta={"type": "input_json_delta", "partial_json": '{"query": "agents"}'})
    ev(type="content_block_stop", index=1)
    ev(type="message_delta", delta={"stop_reason": "tool_use"})
ev(type="message_start", message={"model": "claude-opus-5-6"})
ev(type="content_block_start", index=0, content_block={"type": "text", "text": ""})
ev(type="content_block_delta", index=0, delta={"type": "text_delta", "text": "It says "})
ev(type="content_block_start", index=1, content_block={"type": "text", "text": "", "citations": []})
ev(type="content_block_delta", index=1, delta={"type": "citations_delta", "citation": {"type": "page_location", "cited_text": "Overview.", "document_index": 0, "start_page_number": 3}})
ev(type="content_block_delta", index=1, delta={"type": "text_delta", "text": "this"})
ev(type="message_delta", delta={"stop_reason": "end_turn"})
say(type="rate_limit_event", rate_limit_info={"utilization": 0.94, "rateLimitType": "seven_day", "resetsAt": 4e9})
say(type="result", subtype="success", is_error=False, usage={"input_tokens": 5}, result="It says this")
