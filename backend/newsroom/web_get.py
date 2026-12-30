"""All requests to the outside go through here.

@relation(R-FIG-4, R-QUA-3, R-QUA-5, scope=file)
"""
import ipaddress
import socket
import time
import urllib.parse
import urllib.request

from . import settings

UA = "Mozilla/5.0 (compatible; newsroom/1.0; personal feed reader)"


def check_public(url):
    """Addresses from feeds and mails must never point into the home network."""
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("not a web address")
    for a in socket.getaddrinfo(u.hostname, None):
        if not ipaddress.ip_address(a[4][0].split("%")[0]).is_global:
            raise ValueError("not a public address")


class PublicRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get(url, timeout=20, tries=2, limit=25_000_000):
    if settings.OFFLINE:
        raise OSError("offline")
    for n in range(tries):
        try:
            check_public(url)
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.build_opener(PublicRedirects).open(req, timeout=timeout) as r:
                b = r.read(limit + 1)
            if len(b) > limit:
                raise ValueError("answer too large")
            return b
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(1.5)
