"""The events of Claude, in the small form that the newsroom uses. For both ways to Claude.

@relation(R-ASK-4, scope=file)
"""
import contextlib
import json

from . import Message, Part, Quote, Search, Text


def small(events):
    asked = None
    for e in events:
        block, delta = getattr(e, "content_block", None), getattr(e, "delta", None)
        if e.type == "message_start":
            yield Message()
        elif e.type == "content_block_start" and block.type == "text":
            yield Part()
        elif e.type == "content_block_start" and block.type in ("tool_use", "server_tool_use"):
            asked = ""
            yield Search()
        elif e.type == "content_block_delta" and delta.type == "input_json_delta" and asked is not None:
            asked += delta.partial_json
        elif e.type == "content_block_stop" and asked is not None:
            with contextlib.suppress(ValueError, AttributeError):
                yield Search(str(json.loads(asked).get("query"))[:120])
            asked = None
        elif e.type == "content_block_delta" and delta.type == "text_delta":
            yield Text(delta.text)
        elif e.type == "content_block_delta" and delta.type == "citations_delta":
            q = delta.citation
            quote = {"text": " ".join(q.cited_text.split())[:700], "page": getattr(q, "start_page_number", None), "source": getattr(q, "document_index", None) or 0}
            if q.type == "web_search_result_location":
                quote |= {"url": q.url, "title": q.title or q.url}
            yield Quote(quote)
