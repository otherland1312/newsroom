"""The chat about the whole newsroom (R-ASK-8): what the model gets to read, and the marks that lead back to items."""
# Requirements: R-ASK-8
import datetime as dt

from . import topics
from .today import answer

MOST = 250          # items
KIND = {"hf": "paper, Hugging Face", "arxiv": "paper, arXiv", "model": "model", "article": "article", "substack": "Substack", "newsletter": "newsletter", "video": "video", "hn": "Hacker News"}
RULES = """

This conversation is about the whole newsroom of the reader: the list of the day, the other items of the last weeks, and the hot topics in the media.
- Each item starts with a mark such as [[a1b2c3d4]]. When you name an item, write its mark right after its title, exactly like that. The page turns the mark into a link. Never invent a mark, and do not explain the marks.
- You see only the beginning of each text. For details of one item, tell the reader to press Investigate on it and ask there.
- When you recommend, choose few items and say why each one fits. Do not recommend items that the reader has done, unless asked.
- You cannot change anything in the newsroom."""


def key_of(day):
    return f"news:{day.isoformat()}"


def document():
    a = answer()
    if not a["items"]:
        raise ValueError("there are no items yet")
    today, state, by = a["today"], a["state"], {i["key"]: i for i in a["items"]}
    rest = [i for i in a["items"] if i["key"] not in today and not state.get(i["key"], {}).get("hidden")]
    rest.sort(key=lambda i: not (state.get(i["key"], {}).get("star") or state.get(i["key"], {}).get("queued")))       # stable: the best stay first

    def line(i, length):
        s = state.get(i["key"], {})
        facts = [KIND[i["kind"]], ", ".join(i["sources"]), i["published"][:10], f"{i['score']} of 10 points", *([f"{i['discussion']['comments']} comments on Hacker News"] if i.get("discussion") else []), *(n for n in ("star", "done", "queued") if s.get(n))]
        body = " ".join(i["body"].split())
        return f"[[{i['mark']}]] {' '.join(i['title'].split())} ({'; '.join(facts)})" + (f"\n{body[:length]}" if body else "")
    out = [f"NEWSROOM on {a['day']}. star: the reader keeps it. done: the reader has read it. queued: it waits for NotebookLM.", "THE LIST OF THE DAY"]
    out += [line(by[k], 600) for k in today if k in by]
    out.append("OTHER ITEMS OF THE LAST 30 DAYS, best first")
    out += [line(i, 220) for i in rest[:MOST]]
    try:
        out.append("HOT TOPICS IN THE MEDIA\n" + topics.document()[0]["body"])
    except ValueError:
        pass
    return [{"kind": "text", "title": f"The newsroom on {a['day']}", "url": "", "body": "\n\n".join(out), "note": ""}]


def today_key():
    return key_of(dt.date.today())
