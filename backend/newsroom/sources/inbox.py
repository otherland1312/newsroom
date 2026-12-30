"""Newsletters from the reader's mailbox (R-BOX).

The mailbox is opened read-only. First only sender, subject and mailing-list marks are read.
The text is read only for senders that the reader follows.

@relation(R-BOX-1, R-BOX-2, R-BOX-3, R-BOX-4, R-BOX-5, scope=file)
"""
import datetime as dt
import email
import email.policy
import hashlib
import html
import imaplib
import re
import urllib.parse

from .. import settings
from ..text import day, item_key, plain

KINDS = ("newsletter",)
HEADERS = "BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE LIST-ID LIST-UNSUBSCRIBE MESSAGE-ID)]"
DAYS = 14


def ready():
    return bool(settings.INBOX_HOST and settings.INBOX_USER and settings.INBOX_SECRET.is_file() and settings.INBOX_SECRET.read_text().strip())


def connect():
    c = imaplib.IMAP4_SSL(settings.INBOX_HOST, timeout=30)
    try:
        c.login(settings.INBOX_USER, settings.INBOX_SECRET.read_text().strip())
    except imaplib.IMAP4.error:
        raise PermissionError("the mail server did not accept the login") from None   # never repeat what the server said
    return c


def parts(answer):
    return [(int(re.search(rb"UID (\d+)", a[0])[1]), a[1]) for a in answer if isinstance(a, tuple)]


def scan(box):
    """All newsletters of the last days: [{uid, address, name, subject, published, id}]. No text is read."""
    box.select(f'"{settings.INBOX_FOLDER}"', readonly=True)
    since = (dt.date.today() - dt.timedelta(days=DAYS)).strftime("%d-%b-%Y")
    uids = box.uid("SEARCH", None, "SINCE", since)[1][0].split()
    out = []
    for i in range(0, len(uids), 200):
        for uid, raw in parts(box.uid("FETCH", b",".join(uids[i:i + 200]).decode(), f"(UID {HEADERS})")[1]):
            m = email.message_from_bytes(raw, policy=email.policy.default)
            if not (m["List-Id"] or m["List-Unsubscribe"]):
                continue
            who = m["From"].addresses[0] if m["From"] and m["From"].addresses else None
            if who and day(m["Date"]):
                out.append({"uid": uid, "address": who.addr_spec.lower(), "name": plain(who.display_name or who.addr_spec, 120),
                            "subject": plain(m["Subject"] or "(no subject)", 300), "published": day(m["Date"]),
                            "id": m["Message-ID"] or f"{who.addr_spec}{m['Date']}{m['Subject']}"})
    return out


def web_address(page):
    """The public address of the post, without personal codes. None if the mail has no clear one."""
    for href in re.findall(r"""href=["'](https?://[^"']+)""", page):
        u = urllib.parse.urlsplit(html.unescape(href))
        m = re.fullmatch(r"/pub/([\w-]+)/p/([\w-]+)", u.path)
        if u.hostname == "open.substack.com" and m:
            return f"https://{m[1]}.substack.com/p/{m[2]}"
        if u.hostname and re.fullmatch(r"/p/[\w-]+", u.path):
            return f"https://{u.hostname}{u.path}"
    return None


def read(raw):
    m = email.message_from_bytes(raw, policy=email.policy.default)
    rich, simple = m.get_body(("html",)), m.get_body(("plain",))
    page = rich.get_content() if rich else ""
    return web_address(page), plain(page) if page else plain(simple.get_content() if simple else "")


def fetch(source, rules, box=None):
    """One followed sender."""
    own = box is None
    box = box or connect()
    try:
        mails = [x for x in scan(box) if x["address"] == source["config"]["address"]]
        out = []
        for x in mails:
            got = parts(box.uid("FETCH", str(x["uid"]), "(UID BODY.PEEK[])")[1])
            if not got:
                continue
            url, body = read(got[0][1])
            words = len(body.split())
            out.append({"title": x["subject"], "url": url or "", "published": x["published"], "author": x["name"], "body": body,
                        "key": item_key(url) if url else "mail:" + hashlib.sha256(x["id"].encode()).hexdigest()[:32],
                        "data": {"words": words} if words >= 300 else {}})
        return out
    finally:
        if own:
            box.logout()
