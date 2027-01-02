"""arXiv: new papers and their search, one request at a time.

@relation(R-CORE-1, R-INT-4, scope=file)
"""
import logging
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET

from .. import web_get
from ..text import day

KINDS = ("arxiv",)
log = logging.getLogger("newsroom.fetch")


def people(names):
    return ", ".join(names[:4]) + (f" and {len(names) - 4} more" if len(names) > 4 else "")


OWN = "(cat:cs.CV OR cat:cs.GR OR cat:cs.AI OR cat:cs.LG OR cat:cs.HC OR cat:cs.MA OR cat:cs.CL OR cat:cs.SE OR cat:cs.CY OR cat:q-bio.NC OR cat:physics.hist-ph)"
WORDS = 40      # in one search, more make the address too long


def ask(query, most, order="submittedDate"):
    q = urllib.parse.urlencode({"search_query": query, "sortBy": order, "sortOrder": "descending", "max_results": most})
    out = []
    for e in ET.fromstring(web_get.get("https://export.arxiv.org/api/query?" + q, timeout=60)).findall("{*}entry"):
        aid = re.sub(r"v\d+$", "", e.findtext("{*}id", "").split("/abs/")[-1])
        out.append({"title": " ".join(e.findtext("{*}title", "").split()), "url": "https://arxiv.org/abs/" + aid,
                    "published": day(e.findtext("{*}published", "")), "body": " ".join(e.findtext("{*}summary", "").split()),
                    "author": people([a.findtext("{*}name", "") for a in e.findall("{*}author")])})
    return out


def fetch(source, rules):
    out = ask(rules["arxiv_query"], rules["arxiv_max"])
    if not out:
        raise ValueError("no papers in the answer")
    words = list(dict.fromkeys(w for w in rules.get("own_words", []) if re.fullmatch(r"[\w .+-]{3,60}", w)))
    for n in range(0, len(words), WORDS):      # what the reader added: more searches, for titles, because these words are more general
        time.sleep(3)      # the pause that arXiv asks for
        try:
            out += ask(OWN + " AND (" + " OR ".join(f'ti:"{w}"' for w in words[n:n + WORDS]) + ")", 150)
        except (OSError, ET.ParseError) as ex:
            log.warning("arxiv, own interests: %s", ex)
    return list({p["url"]: p for p in out}.values())
