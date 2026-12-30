"""Pictures go through this server: the sources do not see the reader, and the phone gets a small file.

@relation(R-FIG-3, R-BOX-5, R-HOST-7, scope=file)
"""
import contextlib
import hashlib
import io
import os
import re
import threading
import time
import urllib.parse

from PIL import Image

from . import settings, web_get

Image.MAX_IMAGE_PIXELS = 60_000_000
FORMATS = ("PNG", "JPEG", "WEBP", "GIF")
WIDTH = 1500
SMALL = "https://substackcdn.com/image/fetch/w_1400,c_limit,f_jpg,q_auto:good,fl_progressive:steep/"
_pdf = threading.Lock()       # the PDF library is not safe for several threads


def picture(url):
    """The picture as (bytes, width, height), or None. url is a web address, or pdf:address#page,left,bottom,right,top"""
    f = settings.CACHE / (hashlib.sha256(url.encode()).hexdigest()[:32] + ".webp")
    b = None
    with contextlib.suppress(FileNotFoundError):
        b = f.read_bytes()
        os.utime(f)
    if b is None:
        try:
            b = load(url)
        except OSError as ex:
            if not isinstance(ex, Image.UnidentifiedImageError):
                return None    # may work later
            b = b""
        except (ValueError, SyntaxError, Image.DecompressionBombError):
            b = b""            # will never work
        settings.CACHE.mkdir(parents=True, exist_ok=True)
        tmp = f.with_name(f"{f.name}.{threading.get_ident()}.tmp")
        tmp.write_bytes(b)
        tmp.replace(f)
        clean()
    if not b:
        return None
    return (b, *Image.open(io.BytesIO(b)).size)


def load(url):
    if url.startswith("pdf:"):
        return from_pdf(url)
    if re.match(r"https://(substack-post-media\.s3\.amazonaws\.com|substackcdn\.com/image/fetch/)", url):
        url = SMALL + urllib.parse.quote(urllib.parse.unquote(re.sub(r"^https://substackcdn\.com/image/fetch/.*?/(?=https?(:|%3A))", "", url)), safe="")
    return small(Image.open(io.BytesIO(web_get.get(url, timeout=12, tries=1, limit=15_000_000)), formats=FORMATS))


def small(im):
    """At most WIDTH wide, as WebP. A clear background becomes white, because diagrams are drawn for white paper."""
    im.seek(0)
    if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
        im = im.convert("RGBA")
        im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), im)
    im = im.convert("RGB")
    im.thumbnail((WIDTH, 2 * WIDTH))
    out = io.BytesIO()
    im.save(out, "WEBP", quality=84, method=4)
    return out.getvalue()


def from_pdf(url):
    import pypdfium2
    address, _, place = url[4:].partition("#")
    page, *box = (float(x) for x in place.split(","))
    b = web_get.get(address, timeout=30, tries=1, limit=40_000_000)
    with _pdf:
        doc = pypdfium2.PdfDocument(b)
        try:
            p = doc[int(page)]
            w, h = p.get_size()
            left, bottom, right, top = box
            return small(p.render(scale=min(4, WIDTH / (right - left)), crop=(left, bottom, w - right, h - top)).to_pil())
        finally:
            doc.close()


def pdf_pages(b):
    import pypdfium2
    with _pdf:
        doc = pypdfium2.PdfDocument(b)
        try:
            return len(doc)
        finally:
            doc.close()


def pdf_page(url, n, load_pdf):
    """A whole page as a picture, n from 1. None if there is no such page."""
    import pypdfium2
    f = settings.CACHE / (hashlib.sha256(f"page:{url}#{n}".encode()).hexdigest()[:32] + ".webp")
    with contextlib.suppress(FileNotFoundError):
        b = f.read_bytes()
        os.utime(f)
        return b
    b = load_pdf(url)
    with _pdf:
        doc = pypdfium2.PdfDocument(b)
        try:
            if not 1 <= n <= len(doc):
                return None
            p = doc[n - 1]
            b = small(p.render(scale=min(4, WIDTH / p.get_width())).to_pil())
        finally:
            doc.close()
    tmp = f.with_name(f"{f.name}.{threading.get_ident()}.tmp")
    tmp.write_bytes(b)
    tmp.replace(f)
    clean()
    return b


def clean():
    """Keep the folder under its limit, oldest use first."""
    files = []
    for p in settings.CACHE.iterdir():
        with contextlib.suppress(FileNotFoundError):      # another request may rename or delete it right now
            s = p.stat()
            if p.suffix != ".tmp" or time.time() - s.st_mtime > 3600:      # a fresh .tmp is being written by another request
                files.append((s.st_mtime, s.st_size, p))
    files.sort(key=lambda x: x[0])
    total = sum(s for _, s, _ in files)
    for _, size, p in files:
        if total <= settings.PICTURE_BYTES:
            break
        p.unlink(missing_ok=True)
        total -= size
