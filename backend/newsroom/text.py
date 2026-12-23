"""Clean text, dates and item keys."""
import email.utils
import hashlib
import html
import re
import urllib.parse


def plain(s, n=20000):
    s = re.sub(r"(?is)<(script|style|svg|figure|head)\b.*?</\1>", " ", s or "")
    s = re.sub(r"(?i)</?(a|abbr|b|code|em|i|mark|s|small|span|strong|sub|sup|u)(\s[^>]*)?>", "", s)   # these do not separate words
    s = html.unescape(re.sub(r"(?s)<!--.*?-->|<[/!?]?[a-zA-Z][^<>]*>", " ", s)).replace("\x00", "")
    s = " ".join(re.sub(r"[\u00ad\u034f\u200b-\u200f\u2060\ufeff]", "", s).split())
    s = re.sub(r"^(Download (as )?PDF|View in browser|Read online)\b[\s:|·]*", "", s, flags=re.I)
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0] + " …"


def day(s):
    s = (s or "").strip()
    if re.match(r"\d{4}-\d\d-\d\d", s):
        return s[:10]
    try:
        return email.utils.parsedate_to_datetime(s).date().isoformat()
    except Exception:
        return None


def item_key(url):
    """The same key means the same item, wherever it was found."""
    m = re.search(r"(?:arxiv\.org/(?:abs|pdf|html)/|huggingface\.co/papers/|alphaxiv\.org/(?:abs|pdf)/)(\d{4}\.\d{4,5})", url)
    if m:
        return "arxiv:" + m[1]
    m = re.search(r"(?:youtube\.com/(?:watch\?(?:\S*?&)?v=|live/|shorts/)|youtu\.be/)([\w-]{11})", url)
    if m:
        return "yt:" + m[1]
    u = urllib.parse.urlsplit(url)
    q = [(k, v) for k, v in urllib.parse.parse_qsl(u.query)
         if not re.match(r"utm_|ref$|source$|fbclid|gclid|r$|s$|token$|publication_id$|post_id$|isFreemail$|triedRedirect$", k)]
    key = "url:" + re.sub(r"^www\.", "", u.netloc.lower()) + u.path.rstrip("/") + ("?" + urllib.parse.urlencode(q) if q else "")
    return key if len(key) <= 500 else "sha:" + hashlib.sha256(key.encode()).hexdigest()
